# 可转债、LOF 与股票策略筛选工具

基于 Flask + AKShare 构建的本地投资研究 Web 应用，支持可转债分析、LOF 折溢价观察，以及 A 股/港股策略筛选。

## 功能特性

- � 全市场可转债列表浏览（债现价、溢价率、信用评级等）
- �📈 查询可转债历史成交数据（价格、成交量、溢价率、正股收盘价、到期收益率等）
- 🔍 查询可转债基础信息（上市/退市日期、转股价、付息结构等）
- 📋 查询转股价格调整记录
- 🥩 使用“小卡叔初筛”快速寻找正收益、小余额且仍有时间价值的候选转债
- 💰 查看 LOF 市价、净值、折溢价、申赎状态与赎回费
- 🔎 使用 PE、PB、市值、净资产和行业条件筛选 A 股/港股
- 🧩 自由组合范围筛选、排序取前 N、行业限制和行业筛选步骤
- 💾 使用 SQLite 缓存选股数据，运行策略时无需重复请求行情接口
- ⚡ 多级缓存（内存缓存 + 本地文件缓存），避免重复请求

## 目录结构

```
cb_tracker/
├── conf/config.toml              # 日志、缓存、数据库和网络配置
├── cb_tracker_src/
│   ├── app.py                    # Flask 应用与 API 路由
│   ├── config.py                 # 配置加载
│   ├── requirements.txt          # Python 依赖
│   ├── bond/
│   │   ├── history.py            # 可转债历史数据
│   │   ├── lof.py                # LOF 数据与折溢价计算
│   │   ├── xiaokashu_screener.py # 小卡叔候选初筛规则
│   │   ├── stock_screener.py     # 股票数据更新与策略执行
│   │   └── screener_db.py        # 选股 SQLite 缓存
│   ├── templates/index.html      # 页面结构
│   └── static/                   # 样式与前端脚本
├── data/                         # SQLite 数据库（运行时生成）
├── cache/                        # 文件缓存（运行时生成）
└── exports/                      # 导出文件（运行时生成）
```

## 安装与运行

### 1. 安装依赖

```bash
python3 -m pip install -r cb_tracker_src/requirements.txt
```

### 2. 启动服务

```bash
python3 cb_tracker_src/app.py
```

服务默认运行在 `http://localhost:5000`。

首次进入“选股”页面且本地数据库为空时，应用会在后台初始化 A 股和港股数据。后续可通过页面上的“更新数据”按钮手动刷新。

## API 接口

### 获取全市场可转债列表

```
GET /api/bond_list
```

返回字段：`债券代码`、`债券简称`、`债现价`、`正股代码`、`正股简称`、`正股价`、`转股溢价率`、`信用评级`、`剩余规模`、`xiaokashu_screen`

`xiaokashu_screen` 是结构化的小卡叔 v1 候选初筛结果：

```json
{
  "version": "v1",
  "status": "pass",
  "reasons": ["满足 v1 初筛条件，仍需核查信用、负债、流动性及重大风险"],
  "metrics": {
    "pretax_ytm": 0.82,
    "remaining_scale": 2.35,
    "remaining_years": 2.104,
    "strong_redeem_status": "",
    "is_active": true
  }
}
```

状态包括 `pass`、`fail` 和 `incomplete`。v1 的通过条件为：税前到期收益率 ≥ 0、剩余规模 ≤ 3 亿元、剩余期限 ≥ 1.5 年，并且不处于“强赎中”或“临近强赎”。边界值按通过处理，缺少关键字段时返回 `incomplete`。

该结果只是利用现有列表数据进行候选初筛，不代表已经核查发行人偿债能力、信用硬伤、流动性、历史波动、题材、股东背景或重大事件，也不构成买入建议。

### 小卡叔核查 SOP

进入单只可转债详情页后，可在「小卡叔 SOP」Tab 中按四个阶段逐项核查：基础事实、硬伤剔除、防守与弹性、执行与复核。每个字段都会同时显示“小卡叔要求”，例如初筛要求剩余期限 ≥1.5 年、剩余规模 ≤3 亿元、税前到期收益率 ≥0%，并排除强赎中或临近强赎。债券代码、名称、现价、转股价、到期日、剩余期限、余额和收益率等客观字段会由系统自动带入，标记为“系统字段·可手填，不阻塞”；如果自动数据缺失，用户仍可直接填写，不要求逐项人工确认。强赎、回售/下修、兑付路径、重大风险、流动性和执行计划等风险判断仍需人工核验。系统自动带入的资料状态仍仅为“已提供”，不会自动视为“已核验”。

每项可记录核查值、数据时间或报告期、来源、资料状态、风险判断和备注。资料状态包括：`provided`、`verified`、`missing`、`conflict`、`not_announced`、`not_applicable`；其中“尚未公告”和“不适用”必须填写理由。记录按转债代码保存在用户数据库 `user.db` 中。

```text
GET    /api/xiaokashu_review?bond_code=113000
POST   /api/xiaokashu_review
DELETE /api/xiaokashu_review?bond_code=113000
```

汇总结果只分为“未完成”“发现硬伤”“待人工判断”和“已完成核查”。“已完成核查”只表示清单资料完整，不代表可以买入、信用安全或收益有保证。

详情页同时保留“目标买入价”计算器，并在其下方提供“三个底部”计算：理性底部按动态同期限市场曲线生成基准、压力（默认+50bp）和极端（默认+100bp）三档，再按逐笔现金流折现；感性底部记录人工经验区间，市场底部记录当前历史查询区间的实际最低成交。曲线基准、数据日期、来源和插值信息需要人工核对；曲线缺失时不回退到历史固定3%/3.5%/4%。买入费用及逐笔税额、费用默认填0，均可按实际情况修改。现金流会根据已获取的付息信息自动带入；若付息信息缺失，需人工补充后才能计算。底部结果只作价格参考，不代表安全底或买入建议。

```text
POST   /api/xiaokashu_review/bottom
DELETE /api/xiaokashu_review/bottom?bond_code=113000
```

底部数据保存在同一份 `t_xiaokashu_review.content_json.bottom_analysis` 中，旧版仅保存 `items` 的记录仍可读取。

---

### 查询历史成交数据

```
GET /api/history?bond_code=113050&start_date=20230101&end_date=20231231
```

| 参数 | 必填 | 说明 |
|------|------|------|
| `bond_code` | ✅ | 可转债代码，如 `113050` |
| `start_date` | ❌ | 开始日期 `YYYYMMDD`，默认取上市日期 |
| `end_date` | ❌ | 结束日期 `YYYYMMDD`，默认取退市日期或今日 |

返回字段：`日期`、`开盘价`、`收盘价`、`最高价`、`最低价`、`成交量`、`转股溢价率`、`转股价值`、`剩余规模`、`正股收盘价`、`到期收益率`

---

### 查询基础信息

```
GET /api/bond_info?bond_code=113050
```

返回字段：`债券代码`、`债券简称`、`债现价`、`正股代码`、`正股简称`、`正股价`、`转股溢价率`、`转股价`、`转股价值`、`信用评级`、`剩余规模`、`上市日期`、`退市日期`、`付息信息`（含起息日、到期日、赎回价、票息率列表、付息日列表）

---

### 查询转股价调整记录

```
GET /api/bond_adj_logs?bond_code=127099
```

### 执行股票筛选策略

```http
POST /api/stock_screener/strategy
Content-Type: application/json

{
  "market": "a_share",
  "steps": [
    {"type": "range", "field": "net_assets", "op": ">=", "value": 100},
    {"type": "sort_limit", "field": "pe", "dir": "asc", "limit": 30}
  ]
}
```

辅助接口：

- `GET /api/stock_screener/db_status`：查看本地数据状态
- `POST /api/stock_screener/update`：后台更新 A 股/港股数据
- `GET /api/stock_screener/industries?market=a_share`：读取本地行业列表

## 缓存说明

数据采用两级缓存策略：

| 级别 | 存储位置 | 有效期 | 适用场景 |
|------|---------|--------|---------|
| 内存缓存 | 进程内存 | 当天有效（次日自动失效） | 所有数据，进程内重复查询直接命中 |
| 本地文件缓存 | `data/bond_cache/` | 永久（退市债数据不再变化） | 已退市可转债，服务重启后仍可直接读取 |

**全市场列表**（`/api/bond_list`）使用独立的内存缓存，有效期 **1 天**，每日首次请求时刷新。

## 依赖

| 包 | 版本要求 | 用途 |
|----|---------|------|
| [AKShare](https://akshare.akfamily.xyz/) | `>=1.12.0` | 可转债数据源 |
| [pandas](https://pandas.pydata.org/) | `>=2.0.0` | 数据处理 |
| [Flask](https://flask.palletsprojects.com/) | 最新 | Web 框架 |
| tomli | Python < 3.11 | 读取 TOML 配置；Python 3.11+ 使用内置 `tomllib` |

## 数据库

### 信用评级编码表

| 评级 | 整数值 | 评级 | 整数值 |
|------|--------|------|--------|
| AAA  | 700    | BB+  | 230    |
| AA+  | 650    | BB   | 210    |
| AA   | 600    | BB-  | 190    |
| AA-  | 550    | B+   | 170    |
| A+   | 500    | B    | 150    |
| A    | 450    | B-   | 130    |
| A-   | 400    | CCC  | 100    |
| BBB+ | 350    | CC   | 70     |
| BBB  | 300    | C    | 50     |
| BBB- | 250    | 其他/未知 | 0 |

### 建表 SQL

**SQLite 版本：**

```sql
CREATE TABLE IF NOT EXISTS t_bond_info (
    id               INTEGER           NOT NULL PRIMARY KEY AUTOINCREMENT,  -- 自增主键
    bond_code        INTEGER UNSIGNED  NOT NULL UNIQUE,                     -- 债券代码（如113050）
    bond_name        VARCHAR(20)       NOT NULL,                            -- 债券简称
    stock_code       INTEGER UNSIGNED,                                      -- 正股代码（如600519）
    stock_name       VARCHAR(20),                                           -- 正股简称
    conv_price       INTEGER UNSIGNED,                                      -- 转股价×100（元），如10.25→1025
    issue_size       INTEGER UNSIGNED,                                      -- 发行规模×100（亿元），如8.00→800
    credit_rating    SMALLINT UNSIGNED,                                     -- 信用评级编码，AAA=700，C=50，未知=0
    listing_date     TIMESTAMP,                                             -- 上市日期
    delist_date      TIMESTAMP,                                             -- 退市日期，NULL=在途
    value_date       TIMESTAMP,                                             -- 起息日
    expire_date      TIMESTAMP,                                             -- 到期日
    redeem_price     INTEGER UNSIGNED,                                      -- 到期赎回价×100（元），如110.00→11000
    coupon_rate_desc VARCHAR(500),                                          -- 利率说明原文
    coupon_rates     VARCHAR(200),                                          -- 各年票息率 JSON数组字符串
    coupon_pay_dates VARCHAR(500),                                          -- 付息日列表 JSON数组字符串
    created_at       TIMESTAMP         NOT NULL DEFAULT CURRENT_TIMESTAMP,  -- 首次入库时间
    updated_at       TIMESTAMP         NOT NULL DEFAULT CURRENT_TIMESTAMP   -- 最后更新时间
);

CREATE UNIQUE INDEX IF NOT EXISTS uk_bond_code ON t_bond_info (bond_code);
```

**MySQL 版本：**

```sql
CREATE TABLE IF NOT EXISTS t_bond_info (
    id               INT UNSIGNED      NOT NULL AUTO_INCREMENT              COMMENT '自增主键',
    bond_code        INT UNSIGNED      NOT NULL                             COMMENT '债券代码（如113050）',
    bond_name        VARCHAR(20)       NOT NULL                             COMMENT '债券简称',
    stock_code       INT UNSIGNED                                           COMMENT '正股代码（如600519）',
    stock_name       VARCHAR(20)                                            COMMENT '正股简称',
    conv_price       INT UNSIGNED                                           COMMENT '转股价×100（元），如10.25→1025',
    issue_size       INT UNSIGNED                                           COMMENT '发行规模×100（亿元），如8.00→800',
    credit_rating    SMALLINT UNSIGNED                                      COMMENT '信用评级编码，AAA=700，C=50，未知=0',
    listing_date     TIMESTAMP         NULL                                 COMMENT '上市日期',
    delist_date      TIMESTAMP         NULL                                 COMMENT '退市日期，NULL=在途',
    value_date       TIMESTAMP         NULL                                 COMMENT '起息日',
    expire_date      TIMESTAMP         NULL                                 COMMENT '到期日',
    redeem_price     INT UNSIGNED                                           COMMENT '到期赎回价×100（元），如110.00→11000',
    coupon_rate_desc VARCHAR(500)                                           COMMENT '利率说明原文',
    coupon_rates     VARCHAR(200)                                           COMMENT '各年票息率 JSON数组字符串',
    coupon_pay_dates VARCHAR(500)                                           COMMENT '付息日列表 JSON数组字符串',
    created_at       TIMESTAMP         NOT NULL DEFAULT CURRENT_TIMESTAMP   COMMENT '首次入库时间',
    updated_at       TIMESTAMP         NOT NULL DEFAULT CURRENT_TIMESTAMP
                     ON UPDATE CURRENT_TIMESTAMP                            COMMENT '最后更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_bond_code (bond_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='可转债基础信息表';
```

---

#### t_bond_daily（日K线行情 + 日度分析指标合并表）

**SQLite 版本：**

```sql
CREATE TABLE IF NOT EXISTS t_bond_daily (
    id                   INTEGER   NOT NULL PRIMARY KEY AUTOINCREMENT,  -- 自增主键
    bond_code            INTEGER UNSIGNED NOT NULL,                     -- 债券代码（关联 t_bond_info.bond_code）
    trade_date           TIMESTAMP NOT NULL,                            -- 交易日期，格式 YYYY-MM-DD 00:00:00

    -- ── 日K线行情字段 ──────────────────────────────────────────────
    open                 INTEGER UNSIGNED,   -- 开盘价×100（元）
    high                 INTEGER UNSIGNED,   -- 最高价×100（元）
    low                  INTEGER UNSIGNED,   -- 最低价×100（元）
    close                INTEGER UNSIGNED,   -- 收盘价×100（元）
    volume               INTEGER UNSIGNED,   -- 成交量（手）
    amount               INTEGER UNSIGNED,   -- 成交额×100（元）

    -- ── 日度分析指标字段 ───────────────────────────────────────────
    conv_premium_rate    INTEGER,            -- 转股溢价率×10000（如 5.23% → 523），可为负
    ytm                  INTEGER,            -- 到期收益率×10000（如 2.10% → 210），可为负
    conv_value           INTEGER UNSIGNED,   -- 转股价值×100（元）
    double_low           INTEGER UNSIGNED,   -- 双低值×100（= 收盘价 + 溢价率×100）

    -- ── 元数据 ────────────────────────────────────────────────────
    created_at           TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at           TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    UNIQUE (bond_code, trade_date)
);

CREATE INDEX IF NOT EXISTS idx_bond_daily_bond_code  ON t_bond_daily (bond_code);
CREATE INDEX IF NOT EXISTS idx_bond_daily_trade_date ON t_bond_daily (trade_date);
```

**MySQL 版本：**

```sql
CREATE TABLE IF NOT EXISTS t_bond_daily (
    id                   INT UNSIGNED  NOT NULL AUTO_INCREMENT              COMMENT '自增主键',
    bond_code            INT UNSIGNED  NOT NULL                             COMMENT '债券代码（关联 t_bond_info.bond_code）',
    trade_date           TIMESTAMP     NOT NULL                             COMMENT '交易日期',

    open                 INT UNSIGNED                                       COMMENT '开盘价×100（元）',
    high                 INT UNSIGNED                                       COMMENT '最高价×100（元）',
    low                  INT UNSIGNED                                       COMMENT '最低价×100（元）',
    close                INT UNSIGNED                                       COMMENT '收盘价×100（元）',
    volume               INT UNSIGNED                                       COMMENT '成交量（手）',
    amount               INT UNSIGNED                                       COMMENT '成交额×100（元）',

    conv_premium_rate    INT                                                COMMENT '转股溢价率×10000，可为负',
    ytm                  INT                                                COMMENT '到期收益率×10000，可为负',
    conv_value           INT UNSIGNED                                       COMMENT '转股价值×100（元）',
    double_low           INT UNSIGNED                                       COMMENT '双低值×100',

    created_at           TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP   COMMENT '首次入库时间',
    updated_at           TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP
                         ON UPDATE CURRENT_TIMESTAMP                        COMMENT '最后更新时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_bond_daily (bond_code, trade_date),
    KEY idx_bond_daily_bond_code  (bond_code),
    KEY idx_bond_daily_trade_date (trade_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='可转债日K线行情+日度分析指标合并表';
```

**字段说明：**

| 字段 | 类型 | 说明 |
|------|------|------|
| `open/high/low/close` | `INTEGER ×100` | 价格×100存整数，避免浮点精度问题 |
| `volume` | `INTEGER` | 成交量，单位：手 |
| `amount` | `INTEGER ×100` | 成交额×100（元） |
| `conv_premium_rate` | `INTEGER ×10000` | 溢价率精度高，×10000（如 5.23% → 523），可为负 |
| `ytm` | `INTEGER ×10000` | 到期收益率同上，可为负 |
| `conv_value` | `INTEGER ×100` | 转股价值×100 |
| `double_low` | `INTEGER ×100` | 双低值 = 收盘价 + 溢价率×100，×100存储 |
