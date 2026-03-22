// sidepanel.js
// RMS CSV Downloader — メインロジック
// Supabase・Slack・APIキーは含まれていません。
// RMS管理画面の自動操作とCSVダウンロードのみを行います。

import { RMS_SCENARIOS } from './config.js';

let stopRequested = false;

// ==========================================
// UI初期化
// ==========================================
document.addEventListener('DOMContentLoaded', async () => {
    // シナリオ一覧をプルダウンへ追加
    const select = document.getElementById('scenarioSelect');
    if (select) {
        for (const [key, scenario] of Object.entries(RMS_SCENARIOS)) {
            const option = document.createElement('option');
            option.value = key;
            option.textContent = scenario.label || key;
            select.appendChild(option);
        }
    }

    // 停止ボタン
    const stopBtn = document.getElementById('stopScenarioBtn');
    if (stopBtn) {
        stopBtn.addEventListener('click', () => {
            stopRequested = true;
            logStatus('停止ボタンが押されました。現在の処理が完了次第停止します...', 'error');
        });
    }

    // 実行ボタン
    const runBtn = document.getElementById('runScenarioBtn');
    if (runBtn) {
        runBtn.addEventListener('click', async () => {
            const key = document.getElementById('scenarioSelect').value;
            const scenario = RMS_SCENARIOS[key];
            if (!scenario) return;

            logStatus(`シナリオ「${scenario.label}」を開始します...`);
            toggleRunningState(true);
            clearLog();

            try {
                await handleNavigation(scenario.navigate);
                if (stopRequested) throw new Error('ユーザーにより停止されました。');
                await handleExtraction(scenario.extract);
            } catch (err) {
                logStatus('エラー/停止: ' + err.message, 'error');
                console.error(err);
            } finally {
                toggleRunningState(false);
            }
        });
    }

    logStatus('準備完了: シナリオを選択して「実行」をクリックしてください', 'success');
});

// ==========================================
// ナビゲーション処理
// ==========================================
async function handleNavigation(steps) {
    if (!steps || steps.length === 0) {
        addLog('ℹ️ ナビゲーションステップなし（手動DLモード）');
        return;
    }

    const stepsArray = Array.isArray(steps) ? steps : [steps];

    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab) throw new Error('アクティブなタブが見つかりません');

    let tabId = tab.id;

    for (const step of stepsArray) {
        if (stopRequested) throw new Error('ユーザーにより停止されました。');

        const label = step.label || step.type;
        addLog(`▶ ${label}`);

        try {
            if (step.type === 'direct_url') {
                await chrome.tabs.update(tabId, { url: step.value });
                await waitForTabLoad(tabId);
                if (step.wait_for) {
                    await waitForElement(tabId, step.wait_for);
                }
                if (step.sleep) await sleep(step.sleep);

            } else if (step.type === 'click_element') {
                const result = await sendMessageToContent(tabId, {
                    action: 'CLICK_ELEMENT',
                    selector: step.value
                });
                if (!result.success) throw new Error(result.error || 'クリック失敗');
                if (step.wait_for) await waitForElement(tabId, step.wait_for);
                if (step.sleep) await sleep(step.sleep);

            } else if (step.type === 'click_by_text') {
                const result = await sendMessageToContent(tabId, {
                    action: 'CLICK_BY_TEXT',
                    text: step.text
                });
                if (!result.success) throw new Error(result.error || `テキスト「${step.text}」が見つかりません`);
                if (step.wait_for_nav) await waitForTabLoad(tabId);
                if (step.sleep) await sleep(step.sleep);

            } else if (step.type === 'select_option') {
                const result = await sendMessageToContent(tabId, {
                    action: 'SELECT_OPTION',
                    selector: step.selector,
                    value: step.value
                });
                if (!result.success) throw new Error(result.error || 'セレクト失敗');
                if (step.sleep) await sleep(step.sleep);

            } else if (step.type === 'input_date_range') {
                // 日付入力フィールドへ値をセット
                await sendMessageToContent(tabId, {
                    action: 'CLICK_BY_TEXT',
                    text: step.start_value
                }).catch(() => {});
                // 汎用的に input[type=date] や日付フィールドを探してセット
                await chrome.scripting.executeScript({
                    target: { tabId },
                    func: (start, end) => {
                        const inputs = document.querySelectorAll('input[type="date"], input[name*="date"], input[name*="Date"], input[id*="date"], input[id*="Date"]');
                        if (inputs.length >= 2) {
                            inputs[0].value = start;
                            inputs[0].dispatchEvent(new Event('change', { bubbles: true }));
                            inputs[1].value = end;
                            inputs[1].dispatchEvent(new Event('change', { bubbles: true }));
                        }
                    },
                    args: [step.start_value, step.end_value]
                });
                if (step.sleep) await sleep(step.sleep);

            } else if (step.type === 'click_row_action') {
                // テーブル行内の特定ボタンをクリック
                if (step.stop_on_text) {
                    const checkResult = await chrome.scripting.executeScript({
                        target: { tabId },
                        func: (text) => document.body.innerText.includes(text),
                        args: [step.stop_on_text]
                    });
                    if (checkResult[0]?.result) {
                        throw new Error(`「${step.stop_on_text}」が表示されたため停止します`);
                    }
                }
                const result = await sendMessageToContent(tabId, {
                    action: 'CLICK_ROW_ACTION',
                    rowText: step.row_text,
                    actionText: step.action_text
                });
                if (!result.success) throw new Error(result.error || '行アクション失敗');
                if (step.sleep) await sleep(step.sleep);
            }

            addLog(`  ✅ 完了`);
        } catch (err) {
            addLog(`  ❌ エラー: ${err.message}`);
            throw err;
        }
    }
}

// ==========================================
// CSV取得処理（ナビゲーション後の最終ステップ）
// ==========================================
async function handleExtraction(extractConfig) {
    if (!extractConfig) return;

    if (extractConfig.type === 'csv_download') {
        if (extractConfig.trigger_selector) {
            const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
            if (tab) {
                const result = await sendMessageToContent(tab.id, {
                    action: 'CLICK_ELEMENT',
                    selector: extractConfig.trigger_selector
                });
                if (result.success) {
                    addLog('📥 CSVダウンロードを実行しました');
                } else {
                    addLog('⚠️ ダウンロードボタンが見つかりませんでした（自動DL済みの場合は正常です）');
                }
            }
        }
        logStatus('✅ CSVのダウンロードが完了しました！\nダウンロードフォルダをご確認ください。', 'success');

    } else if (extractConfig.type === 'dom_scrape') {
        addLog('ℹ️ 画面スクレイピングモード（このバージョンでは取得のみ）');
        logStatus('✅ 処理完了', 'success');
    }
}

// ==========================================
// ユーティリティ関数
// ==========================================
async function sendMessageToContent(tabId, message) {
    return chrome.tabs.sendMessage(tabId, message).catch(() => ({ success: false }));
}

function waitForTabLoad(tabId) {
    return new Promise((resolve) => {
        const listener = (updatedTabId, changeInfo) => {
            if (updatedTabId === tabId && changeInfo.status === 'complete') {
                chrome.tabs.onUpdated.removeListener(listener);
                setTimeout(resolve, 500);
            }
        };
        chrome.tabs.onUpdated.addListener(listener);
        // タイムアウト: 15秒
        setTimeout(() => {
            chrome.tabs.onUpdated.removeListener(listener);
            resolve();
        }, 15000);
    });
}

async function waitForElement(tabId, selector, timeout = 10000) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
        const result = await sendMessageToContent(tabId, {
            action: 'CHECK_ELEMENT',
            selector
        });
        if (result.exists) return;
        await sleep(500);
    }
    console.warn(`waitForElement timeout: ${selector}`);
}

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

// ==========================================
// UI ヘルパー
// ==========================================
function logStatus(msg, type = 'normal') {
    const el = document.getElementById('statusMessage');
    if (el) {
        el.textContent = msg;
        el.className = 'status ' + type;
        if (type === 'error') {
            el.style.backgroundColor = '#f8d7da';
            el.style.color = '#721c24';
        } else if (type === 'success') {
            el.style.backgroundColor = '#d4edda';
            el.style.color = '#155724';
        } else {
            el.style.backgroundColor = 'transparent';
            el.style.color = '#333';
        }
    }
    console.log(`[Status] ${msg}`);
}

function addLog(msg) {
    const logArea = document.getElementById('logArea');
    const logList = document.getElementById('logList');
    if (!logList) return;
    if (logArea) logArea.style.display = 'block';
    const line = document.createElement('div');
    line.textContent = msg;
    line.style.marginBottom = '2px';
    logList.appendChild(line);
    logList.scrollTop = logList.scrollHeight;
    console.log(`[Log] ${msg}`);
}

function clearLog() {
    const logList = document.getElementById('logList');
    if (logList) logList.innerHTML = '';
    const logArea = document.getElementById('logArea');
    if (logArea) logArea.style.display = 'none';
}

function toggleRunningState(isRunning) {
    const runBtn = document.getElementById('runScenarioBtn');
    const stopBtn = document.getElementById('stopScenarioBtn');
    const select = document.getElementById('scenarioSelect');

    if (runBtn) runBtn.disabled = isRunning;
    if (select) select.disabled = isRunning;
    if (stopBtn) stopBtn.style.display = isRunning ? 'inline-block' : 'none';

    stopRequested = false;
}
