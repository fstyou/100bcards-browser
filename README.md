本项目完全由 GPT-6.2 Sol + Codex 开发。

# 历史卡片档案

查询 [100 Billion Cards](https://100bcards.com/) 的公开历史人物数据，可筛选人物、查看和排序天赋，并生成获取当前人物卡片的控制台代码。  
游戏礼物码请通过游戏内分享功能获取。

地址：[https://fstyou.github.io/100bcards-browser/](https://fstyou.github.io/100bcards-browser/)。

## 本地构建

安装 Node.js 20 或更新版本。在项目目录运行 `node scripts/build.mjs --snapshot`，再运行 `python3 -m http.server 8765 --directory dist`，浏览器打开 `http://localhost:8765`。将构建命令的 `--snapshot` 改成 `--live` 可以在构建时读取当前官网数据。
