// config.js
// RMSレポート取得・CSV自動ダウンロード用の設定ファイル
// ここで「どの画面に移動するか」「どんな操作をするか」「CSVの列マッピング」を定義します。
// ※ APIキー・パスワードなどの秘密情報は含まれていません。

// ==========================================
// 日付計算ロジック
// ==========================================
const TODAY_OBJ = new Date();
const TODAY = TODAY_OBJ.toISOString().split('T')[0]; // フォーマット: YYYY-MM-DD

// 前年同月の日付を計算 (YoY比較用)
const lastYear = new Date(TODAY_OBJ);
lastYear.setFullYear(lastYear.getFullYear() - 1);
const LY_YEAR = lastYear.getFullYear();
const LY_MONTH = ('0' + (lastYear.getMonth() + 1)).slice(-2);

const LAST_YEAR_START = `${LY_YEAR}-${LY_MONTH}-01`;
const lastDayOfLastYearMonth = new Date(LY_YEAR, lastYear.getMonth() + 1, 0);
const LAST_YEAR_END = lastDayOfLastYearMonth.toISOString().split('T')[0];

// ==========================================
// シナリオ定義
// ==========================================
// 各シナリオは以下の構造を持ちます:
//   label       : サイドパネルのプルダウンに表示される名前
//   file_pattern: ドロップされたCSVファイル名の判定パターン（正規表現）
//   navigate    : RMS画面を自動操作する手順リスト
//   extract     : CSVの解析設定（エンコード・列マッピング）

export const RMS_SCENARIOS = {

    // ============================================================
    // シナリオ1: 商品分析（今期）
    // 目的: 今月の商品別売上・アクセスをCSVで取得する
    // ============================================================
    item_analysis_current: {
        label: "商品分析（今期）",
        file_pattern: /item_list/i,
        navigate: [
            {
                type: "direct_url",
                value: "https://datatool.rms.rakuten.co.jp/access/item",
                label: "商品分析TOPへ"
            },
            {
                type: "click_by_text",
                text: "月次",
                sleep: 1000,
                label: "月次を選択"
            },
            {
                type: "click_by_text",
                text: "全商品CSV",
                wait_for_nav: true,
                label: "全商品CSVボタンをクリック"
            },
            {
                type: "click_by_text",
                text: "全件",
                label: "全件を選択"
            },
            {
                type: "click_by_text",
                text: "ダウンロード",
                sleep: 3000,
                label: "ダウンロード実行"
            }
        ],
        extract: {
            type: "csv_download",
            encoding: "Shift_JIS",
            mapping: {
                "商品管理番号": "item_url",
                "商品番号": "item_number",
                "商品名": "item_name",
                "アクセス人数": "visitors",
                "売上金額": "sales_amount",
                "転換率": "cvr",
                "客単価": "aov"
            }
        }
    },

    // ============================================================
    // シナリオ2: 商品分析（前期）
    // 目的: 前年同月の商品別売上データを取得する
    // ============================================================
    item_analysis_prev_year: {
        label: "商品分析（前期）",
        file_pattern: /item_list/i,
        navigate: [
            {
                type: "direct_url",
                value: "https://datatool.rms.rakuten.co.jp/access/item",
                label: "商品分析TOPへ"
            },
            {
                type: "click_by_text",
                text: "月次",
                label: "月次を選択"
            },
            {
                type: "input_date_range",
                start_value: LAST_YEAR_START,
                end_value: LAST_YEAR_END,
                label: `前年同月を入力 (${LAST_YEAR_START}〜${LAST_YEAR_END})`
            },
            {
                type: "click_by_text",
                text: "全商品CSV",
                wait_for_nav: true,
                label: "全商品CSVボタンをクリック"
            },
            {
                type: "click_by_text",
                text: "全件",
                label: "全件を選択"
            },
            {
                type: "click_by_text",
                text: "ダウンロード",
                sleep: 3000,
                label: "ダウンロード実行"
            }
        ],
        extract: {
            type: "csv_download",
            encoding: "Shift_JIS",
            mapping: {
                "商品管理番号": "item_url",
                "商品番号": "item_number",
                "商品名": "item_name",
                "アクセス人数": "visitors",
                "売上金額": "sales_amount",
                "転換率": "cvr",
                "客単価": "aov"
            }
        }
    },

    // ============================================================
    // シナリオ3: 売上分析_日次（CSV）
    // 目的: 店舗全体の売上・アクセス・転換率を日別で取得する
    // ============================================================
    daily_sales_csv: {
        label: "売上分析_日次（CSV）",
        file_pattern: /sales_daily|dl-report|売上|分析用レポート/i,
        navigate: [
            {
                type: "direct_url",
                value: "https://datatool.rms.rakuten.co.jp/datatool/data/report",
                wait_for: "#js-select-report",
                sleep: 3000,
                label: "レポートTOPへ移動"
            },
            {
                type: "select_option",
                selector: "#js-select-report",
                value: "2",
                label: "レポートを選択（1-2 売上分析_日次）"
            },
            {
                type: "click_element",
                value: "#js-search-report",
                wait_for: "#js-csvdownload-modal",
                label: "レポートを表示"
            },
            {
                type: "click_element",
                value: "#js-csvdownload-modal",
                wait_for: "#csvDlModal.show",
                sleep: 1000,
                label: "CSVダウンロードモーダルを開く"
            }
        ],
        extract: {
            type: "csv_download",
            trigger_selector: "#js-csvdownload",
            encoding: "Shift_JIS",
            csv_options: {
                header_row_index: 0,
                data_start_index: 1,
                use_index_mapping: true
            },
            // 列番号（0始まり）でマッピング
            // A列=日付, C列=売上, D列=アクセス人数, E列=転換率, F列=客単価
            mapping: {
                "0": "date",
                "2": "overall_sales",
                "3": "overall_access",
                "4": "overall_cvr",
                "5": "overall_aov"
            }
        }
    },

    // ============================================================
    // シナリオ4: RPP今期KW別
    // 目的: 今期のRPPキーワード別実績CSVを手動DLしてから読み込む
    // ============================================================
    rpp_kw_report: {
        label: "RPP今期KW別",
        file_pattern: /keyword|all_keyword/i,
        navigate: [], // 手動DL後にドロップ
        extract: {
            type: "csv_download",
            encoding: "Shift_JIS",
            mapping: {
                "キーワード": "keyword",
                "実績額": "cost",
                "売上": "sales",
                "ROAS": "roas",
                "CTR": "ctr",
                "CPC": "cpc",
                "CVR": "cvr"
            }
        }
    },

    // ============================================================
    // シナリオ5: RPP前期KW別（前年同月）
    // 目的: 昨年のRPPキーワード別実績を自動取得する
    // ============================================================
    rpp_kw_report_prev_year: {
        label: "RPP前期KW別",
        file_pattern: /rpp_keyword_reports.*old/i,
        navigate: [
            {
                type: "direct_url",
                value: "https://ad.rms.rakuten.co.jp/rpp/reports",
                label: "RPPレポートTOPへ"
            },
            {
                type: "click_by_text",
                text: "キーワード別",
                label: "キーワード別タブをクリック"
            },
            {
                type: "input_date_range",
                start_value: LAST_YEAR_START,
                end_value: LAST_YEAR_END,
                label: `前年同月を入力 (${LAST_YEAR_START}〜${LAST_YEAR_END})`
            },
            {
                type: "click_by_text",
                text: "全キーワードレポートダウンロード",
                sleep: 3000,
                label: "全キーワードDLへ進む"
            },
            {
                type: "direct_url",
                value: "https://ad.rms.rakuten.co.jp/rpp/download",
                label: "ダウンロード履歴画面へ遷移"
            },
            {
                type: "click_row_action",
                row_text: TODAY,
                action_text: "ダウンロード",
                stop_on_text: "対象データがありません",
                sleep: 3000,
                label: "本日のレポートをDL"
            }
        ],
        extract: {
            type: "csv_download",
            encoding: "Shift_JIS",
            mapping: {
                "キーワード": "keyword",
                "実績額": "cost",
                "売上": "sales",
                "ROAS": "roas",
                "CTR": "ctr",
                "CPC": "cpc",
                "CVR": "cvr"
            }
        }
    },

    // ============================================================
    // シナリオ6: RPP月次レポート
    // 特徴: ヘッダー行が9行目にある特殊なCSVに対応
    // ============================================================
    rpp_monthly_report: {
        label: "RPP月次レポート",
        file_pattern: /^rpp_monthly/i,
        navigate: [], // 手動DL後にドロップ
        extract: {
            type: "csv_download",
            encoding: "Shift_JIS",
            csv_options: {
                header_row_index: 8, // 0から数えて8番目（=9行目）がヘッダー
                data_start_index: 9,
                use_index_mapping: false
            },
            mapping: {
                "日付": "date",
                "実績額(合計)": "cost",
                "クリック数(合計)": "clicks",
                "売上金額(合計720時間)": "sales",
                "売上件数(合計720時間)": "orders",
                "CTR(%)": "ctr_source",
                "売上金額(合計12時間)": "sales_12h",
                "売上件数(合計12時間)": "orders_12h"
            }
        }
    }
};
