# 掌上冰岛计划 · Pocket Iceland

一份可以装进手机、离线打开的中英双语冰岛旅行地图。按季节找地点，沿着雷克雅未克的步行路线探索，把想去的地方、实地笔记和同行账目留在自己的设备上。

Pocket Iceland is a bilingual offline field atlas. Browse Iceland by season, follow Reykjavík walks and keep a shared-expense ledger on your device.

## 打开地图

拿到离线文件后，在支持 JavaScript 的现代浏览器中打开 `index.html`。地图、地点名录、步行路线和 AA 账本都已嵌入。手机文件管理器若只显示文档预览，请选择用浏览器打开。右上角可切换中英文。

从源码构建需要 Node.js 20 或更新版本。以下两个命令均可离线执行，无需先安装依赖。

```sh
npm run build
npm run check
```

打开生成的 `dist/index.html`。可以单独分享该文件，也可以将 `dist/iceland-aa-ledger.html` 给只需要记账的同行。构建出的文件可以复制到其他目录或设备。

## 可以做什么

- **查找地点。** 90 篇地点指南覆盖 8 个地区。按季节、地区、兴趣和来源筛选，查看所选地点的到访依据与核对日期。支持想去清单和筛选结果 CSV 导出。
- **查看全国调查。** 2,191 条冰岛旅游局调查记录保留了原始地名、市镇、坐标和准入分类。季节筛选作用于精选指南。原调查的准入记录有独立图层。
- **走雷克雅未克。** 三条 Citywalk 共用 14 个站点，提供建议停留时间、缩短路线的选择和本机打卡。城市站点与已有指南合并后，全岛地图上共有 101 个精选地点。
- **比较天气。** 打开“天气选方向”，选择出发地、半径与时刻，再点“查询预报”连接冰岛气象局。面板会比较最多 21 个站点的云、风、降水与日照，并显示模型起报时间和下载时间。失联时可以回看缓存，过期缓存停止提供方向建议。官方预警、道路信息和外部导航链接需要联网。
- **提交本机草稿。** 可从地点查询新建，也可在允许进入的调查记录上补充游玩资料。保存后导出 JSON 给维护者核对。草稿包含来源、日期和授权字段；网站本身不会发送投稿。
- **分摊费用。** AA 账本支持参与者、按份或按金额分摊、退款、还款和手动汇率，提供 JSON 备份与恢复、CSV 明细。每台设备分别保存，备份可转移到另一台设备。清除浏览器数据或换一个文件位置可能改变可读取的本地记录。

## 修改指南和数据

| 文件 | 维护内容 |
| --- | --- |
| `data/catalog.json` | 地区、季节、开放状态的中英名称与目录来源 |
| `data/places.json` | 地点 ID、坐标、双语介绍、四季状态、来源、实地观察 |
| `data/citywalk.json` | 城市站点、资料来源、步行顺序、预计用时和替代走法 |
| `data/inventory.json` | 旅游局调查快照、原始标识、下载出处与署名 |
| `data/land.geojson`、`data/roads.geojson` | WGS84 海岸和道路，坐标按经度、纬度排列 |
| `atlas.html`、`assets/` | 双语页面、地图交互、离线样式、天气功能 |
| `ledger/` | 独立 AA 账本、计算内核和测试 |

编辑地点时保留稳定的 ID。可核实的季节状态需要双语说明、来源网址和核对日期。仍待核实的季节使用 `unknown`。新增城市路线时将 `stopIds` 指向同文件中的站点；已有指南对应的城市站点可使用相同 ID，或用 `placeId` 引用。

运行 `npm run check` 会校验资料、ID 和 GeoJSON，执行天气与账本测试，重新生成离线文件并检查发布内容。可以用本机 Chrome 运行额外的浏览器验收；这一步需要先安装开发依赖。

首次发布前可执行 `node scripts/check-release-privacy.mjs --initial`。它还会检查本地 Git 是否配置远端，以及是否含有较早的提交或历史对象。

```sh
npm ci
npm run build
npm run check:browser
```

浏览器验收直接打开本地文件，覆盖窄屏布局、语言切换、图层、收藏、投稿与导出、天气缓存、账本分摊与恢复。天气接口由测试样本代答。已安装 Edge 时可将环境变量 `PLAYWRIGHT_CHANNEL` 设为 `msedge`。

## 使用与转载

项目自有程序使用 MIT 许可。原创指南文字由 Pocket Iceland contributors 以 CC BY 4.0 提供。转载原创文字时注明“掌上冰岛计划 / Pocket Iceland contributors”、给出许可链接，修改后说明改动。地图引擎、调查资料和地理数据各有自己的署名与使用条件。离线地图的“来源与许可”可查看随文件提供的声明。[程序许可](LICENSE) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · [第三方数据与署名](THIRD_PARTY.md)
