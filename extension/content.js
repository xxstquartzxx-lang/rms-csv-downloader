// content.js
// RMS管理画面へ注入されるスクリプト。
// sidepanel.jsからのメッセージを受け取り、ページ操作（クリック・選択・スクレイピング）を実行する。

console.log("RMS CSV Downloader: content.js loaded");

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    console.log("Received action:", request.action);

    try {
        switch (request.action) {
            case "CHECK_ELEMENT":
                // 指定要素が存在するか確認
                const exists = !!document.querySelector(request.selector);
                sendResponse({ success: true, exists: exists });
                break;

            case "CLICK_ELEMENT":
                // 指定要素をクリック
                const clickable = document.querySelector(request.selector);
                if (clickable) {
                    clickable.click();
                    sendResponse({ success: true });
                } else {
                    sendResponse({ success: false, error: "Element not found: " + request.selector });
                }
                break;

            case "SELECT_OPTION":
                // ページ内コンテキストで実行しないとjQueryイベントが反応しない場合があるため、
                // scriptタグを注入して実行する
                const scriptContent = `
                    (function() {
                        try {
                            var sel = document.querySelector('${request.selector}');
                            if (sel) {
                                sel.value = '${request.value}';
                                for (var i = 0; i < sel.options.length; i++) {
                                    if (sel.options[i].value == '${request.value}') {
                                        sel.options[i].selected = true;
                                    } else {
                                        sel.options[i].selected = false;
                                    }
                                }
                                if (typeof jQuery !== 'undefined') {
                                    jQuery(sel).val('${request.value}').trigger('change').trigger('input').trigger('blur');
                                } else {
                                    sel.dispatchEvent(new Event('input', { bubbles: true }));
                                    sel.dispatchEvent(new Event('change', { bubbles: true }));
                                    sel.dispatchEvent(new Event('blur', { bubbles: true }));
                                }
                            }
                        } catch(e) {
                            console.error("Injection error:", e);
                        }
                    })();
                `;

                const script = document.createElement('script');
                script.textContent = scriptContent;
                (document.head || document.documentElement).appendChild(script);
                script.remove();

                sendResponse({ success: true, note: "Executed via page script" });
                break;

            case "CLICK_BY_TEXT":
                // テキスト内容で要素を探してクリック
                const targets = document.querySelectorAll('a, button, input[type="submit"], input[type="button"], span, div');
                let found = false;
                for (let el of targets) {
                    const textContent = el.innerText || el.value || "";
                    if (textContent && textContent.includes(request.text)) {
                        console.log(`Clicking element by text '${request.text}':`, el);
                        el.click();
                        found = true;
                        sendResponse({ success: true, message: `Clicked element with text: ${request.text}` });
                        break;
                    }
                }
                if (!found) {
                    console.error(`Element with text '${request.text}' not found`);
                    sendResponse({ success: false, error: `Element with text '${request.text}' not found` });
                }
                break;

            case "CLICK_ROW_ACTION":
                // 特定のテキスト（日付など）を含む行を探し、その中の特定のアクション（ダウンロードなど）をクリック
                const rows = document.querySelectorAll('tr, div.row, div.item');
                let rowFound = false;

                for (let row of rows) {
                    if (row.innerText && row.innerText.includes(request.rowText)) {
                        const buttons = row.querySelectorAll('a, button, input[type="button"], span');
                        for (let btn of buttons) {
                            if (btn.innerText && btn.innerText.includes(request.actionText)) {
                                console.log(`Clicked '${request.actionText}' in row '${request.rowText}'`);
                                btn.click();
                                rowFound = true;
                                sendResponse({ success: true, message: "Clicked target in row" });
                                return;
                            }
                        }
                    }
                }

                if (!rowFound) {
                    console.error(`Row with text '${request.rowText}' containing '${request.actionText}' not found`);
                    sendResponse({ success: false, error: "Target row/button not found" });
                }
                break;

            default:
                sendResponse({ success: false, error: "Unknown action" });
        }
    } catch (err) {
        console.error(err);
        sendResponse({ success: false, error: err.message });
    }

    return true; // async support
});
