# 英语口语闯情关

Cocos Creator 3.8.8 微信小游戏，游戏内英文名为 Speaking Quest。共 400 关、1,160 套英语情景和 5,180 个完整路径回应轮次。

| 级别 | A1 | A2 | B1 | B2 | C1 | C2 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 关卡 | 20 | 20 | 40 | 80 | 80 | 160 |
| 每套回应轮数 | 3 | 3–4 | 4 | 4 | 4–5 | 5 |

## 2D 任务关

- **A1 第 3 关 问路**可在街头找图书馆，或在商场找出口。问清地点、确认转向后，亲自核对面包店或电梯，走到入口完成任务。
- **A1 第 4 关 买咖啡**有社区咖啡店和机场咖啡吧两张可操作地图。社区咖啡店是场景表现样板，点地面行走会留下路线，靠近时玻璃门打开。确认后打印小票、咖啡机开始萃取，取餐灯亮后可以报号拿杯，把咖啡实际交到 Avery 手中。拿错可以回柜台改口。
- **A1 第 5 关 问价钱**可去便利店用 $2 买一瓶水，或去市集用 $6 买两袋苹果。可以看价签、开口问价并纠正商品或数量，确认后付款，再去取货点拿走商品。
- **B2 第 1 关 会议提反对意见**可走到与会者或白板前收集资料。周五试点、周二全量两条路线均可签发，计划会更新到白板。
- 选择 **Speaking practice** 可用麦克风练习。解锁后选择 **Play mission** 记录主线完成情况。听 NPC 说完后按 **Hold to speak**，也可在设置里改用 **Tap to speak**。每轮有英文表达目标，按 **Example** 可免费展开一句参照当前情景的完整例句，随后用麦克风回答。触控还可用于移动、取物和交付。
- 录音后可查看 **Heard:**，检查识别结果。要重听 NPC 时使用 **Replay** 或 **Replay audio**。咖啡店可以说 **Yes, please** 或直接复述正确的完整订单进行确认。

## 打开工程

在 Cocos Dashboard 导入本目录，打开 `assets/scenes/Boot.scene`。可运行以下命令生成网页预览和微信小游戏包。

```sh
npm run build:web
npm run build:wechat
npm run preview
```

各关使用俯视地图。查看任务信息后，走到 NPC 身边开口，再到亮灯的交付点完成任务。共享地图按 13 种环境主题绘制，场地内的角色、家具和道具分层渲染。专属地图的移动、制作、取货和协商规则按关卡配置。场景范围按钮可直接跳到某一组关卡。原有已解锁级别和成绩会从旧存档迁移。

浏览器访问 `http://127.0.0.1:8179/`，需要支持英文 Web Speech 的浏览器和麦克风权限，识别可能由浏览器服务处理。微信版需为目标 AppID 配置获准的语音识别插件，再导入 `build/wechatgame` 验证。

## 音频和检查

```sh
npm test
npm run check:types
npm run check:content
npm run check:content -- --require-audio
python3 -m unittest discover -s tests -p 'azure_audio_test.py'
```

使用 Node.js 24、Cocos Creator 3.8.8 和 FFmpeg。生成音频时另需 Python 和 `tencentcloud-sdk-python-tts`。独有对白有录音时直接播放，通用提问使用同人物的云端录音，独有现场事实显示在英文简报上。`npm run check:content` 验证录音覆盖、台本、分支以及每个玩家回应节点的参考句能否通过本轮内容判定。`--require-audio` 另外要求每条台本都有独立的完整版录音。

```sh
# 为一个指定开场保留专属录音。
npm run generate:audio -- --only C2_160_A_1 --missing-only
# 用 Azure 补某一批缺失录音。
npm run generate:audio -- --select 'C2_[0-9]{2}_[BC]_[14]' --provider azure --missing-only
```

腾讯云凭证从 `TENCENT_CLOUD_SECRET_ID`、`TENCENT_CLOUD_SECRET_KEY` 读取。Azure 从 `AZURE_SPEECH_KEY`、`AZURE_SPEECH_REGION` 或官方示例的 `SPEECH_KEY`、`SPEECH_REGION` 读取。凭证仅用于开发机生成静态音频。 [Azure Speech 合成接口](https://learn.microsoft.com/zh-cn/azure/ai-services/speech-service/rest-text-to-speech)

## 文档

- [新玩法设计 · 2D 任务闯关](docs/GAMEPLAY.md)
- [完整设计](docs/DESIGN.md)
- [开发进度](docs/PROGRESS.md)
- [开发交接](docs/HANDOFF.md)
