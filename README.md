# 酒馆法克尔 (KCD Farkle)

《天国：拯救》法克尔（Farkle）双人联机摇骰子手机网页游戏。

## 特性
- 双人在线实时联机（4 位房间号 + 邀请链接）+ 单人试玩（对战酒馆老板）
- 移动端「摇一摇」模拟摇骰 + 实时同步对手骰盅动画与 Web Audio 骨骰音效
- 支持长按摇骰 / 松手开盅、点击速摇，节奏明快
- 可选积分目标：1500 / 2000 / 4000 / 6000 / 10000

## 本地运行
```bash
npm install
npm start
```
默认监听 `http://localhost:3000`。

## 公网部署（支持远程联机 + 手机 HTTPS 摇一摇）
本项目仅依赖 Node.js 与 `ws`，可直接部署到支持 WebSocket 的托管平台（如 Render、Railway、Zeabur、Fly.io）：
- **Build Command**: `npm install`
- **Start Command**: `npm start`
- 平台自动提供 `PORT` 环境变量与免费 **HTTPS/WSS** 证书（开启 HTTPS 后，iOS/Android 手机均可正常授权使用摇一摇）。
