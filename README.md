# 历史卡片档案

查询 [100 Billion Cards](https://100bcards.com/) 的公开历史人物数据，可筛选人物、查看和排序天赋，并生成设置当前卡片的控制台代码。游戏礼物码可通过游戏内分享功能获取。

网页地址 [历史卡片档案](https://fstyou.github.io/100bcards-browser/)。

## 本地构建

安装 Node.js 20 或更新版本。在项目目录运行 `node scripts/build.mjs --snapshot`，再运行 `python3 -m http.server 8765 --directory dist`，浏览器打开 `http://localhost:8765`。将构建命令的 `--snapshot` 改成 `--live` 可以在构建时读取当前官网数据。

## 发布与数据

在仓库的 Settings → Pages 将发布来源设为 GitHub Actions。推送 main 会重新发布，定时更新安排在每天 10:17（北京时间）。手动更新可在 Actions → Publish catalog to Pages → Run workflow 执行。勾选快照选项即可重新部署随仓库保存的基准数据。

构建时仅解析官网公开页面的人物与天赋字段。六项峰值和卡面总分取自已核对的快照，按人物编号及生卒信息匹配。解析或校验失败时本次工作流停止，原有 Pages 部署继续提供服务。
