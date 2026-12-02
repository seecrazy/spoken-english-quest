# 《英语口语闯情关》完整详细设计文档

微信小游戏 · Cocos Creator 3.8.8 · 无自建游戏后端 · CEFR A1–C2 情景口语闯关

设计版本 2 · 2026-11-29。工程提供 A1–C2 共 400 关。微信平台能力取决于目标 AppID 的权限和真机验收。

> 下文记录对话和进度设计。第一人称 3D 操作、场景任务和结算规则见 [场景玩法设计](GAMEPLAY.md)。

## 1. 产品定位与核心体验

面向想练口语的学生和职场人。玩家选关、随机抽取情景、听 NPC 提问、录音回应。每轮符合表达目标后 NPC 接话，失败留在当前轮并收到具体反馈。走完全程后开门、评星、解锁下一关。结算页提示还有几套变体待通关。

CEFR 用于组织口语互动任务，从简短的日常问答逐步引入追问、反驳、斡旋和即兴应答。星级反映游戏内任务完成表现，规则判定侧重可观察表达。发音与语义的覆盖由台本样本复核。 [Council of Europe CEFR Companion Volume](https://www.coe.int/en/web/common-european-framework-reference-languages/cefr-companion-volume-and-its-language-versions)

## 2. 品牌包装

| 用途 | 文案或规格 |
| --- | --- |
| 注册、详情和启动 | 英语口语闯情关 |
| 分享卡和好友榜 | 口语闯情关 |
| 副标 | 情景口语 400 关 · 每关 2–3 套对话 |
| 分享短介绍 | 每关多套情景，开口说英语，从 A1 闯到 C2。 |
| 分享标题 | 我在《口语闯情关》挑战第 X 关，你能过吗？ |
| 麦克风说明 | 本游戏需要麦克风来听你说英语。 |

详情页介绍：

> 从咖啡店里的一句自我介绍，到会议桌上的一次礼貌反驳，《英语口语闯情关》把英语口语练习变成 400 个可以反复挑战的任务。每关有两到三套情景，换一个地点，就会遇到不同的 NPC 和追问。听完一句，用自己的英语回应。卡住时从当前这一轮再试。六个级别从基本问答走到多方协调。完成任务后可以收集未玩过的情景，挑战更高星级。

头像用暖橙对话气泡与深蓝钥匙孔，孔内可见黄色 ABC，气泡左下嵌白色麦克风。母图 1024×1024，居中安全区 800×800，并检查 144×144 的辨识度。启动图配「开口才能过关」。分享图展示情景名、星和变体进度，详情首图展示六级地图。首页使用同色系开门插画，发布头像使用同一品牌图形。

### Echo Isles 美术素材

主线将关卡建筑作为画面主体。远景采用海湾光色，石台、拱廊、渡船和升降台由 Cocos 按各章当前状态绘制。前两章使用暖曦，中间两章使用雨后青潮，后两章使用靛紫月夜。标题使用 Instrument Serif，遵循随字体分发的 [SIL OFL](../assets/world_art/voyage/OFL-InstrumentSerif.txt)。

三张 JPEG 由内置 ImageGen 生成并压缩后随 `world_art` 分包发布。参考方向为《纪念碑谷》的建筑构图和《阿尔托的冒险》的远景层次与光色。[ustwo 美术分享](https://www.gdcvault.com/play/1022299/The-Art-of-Monument) · [Team Alto 制作资料](https://altosadventure.com/press/spiritofthemountain/)

三张远景使用同一组构图约束。

> Use case: stylized-concept. Create an original full-bleed scenic backdrop plate for a portrait mobile puzzle game called Echo Isles (the picture contains absolutely no text or UI). 9:16 vertical composition. Environmental background only: in gameplay a miniature, solid limestone architectural diorama will be overlaid at screen y=32–68%, so the area below the far horizon is still open water, subdued and consistent with no dominant foreground subjects. Landscape horizon and lowest distant silhouettes near 28% from the TOP, NOT in the middle. Upper 18% mostly clean softly graded atmosphere for small pale UI text. All significant shapes are distant. Sophisticated editorial travel-poster sense of depth and unusually restrained shape language. Overlapping luminous low-poly coastal landforms on the edges, gentle layered silhouette rhythm, tiny drawn ripples with subtle relevant highlights. Restrained illustrated surface grain; controlled, deliberate palette; painterly atmospheric aerial perspective, no realistic photos. No actual game screenshots, no architecture that looks playable, no platforms, no islands floating, no paths, no characters, no text, no border, no overlays or UI.

- [暖曦](../assets/world_art/voyage/dawn.jpg) — Indigo to dusty periwinkle twilight over a large Mediterranean bay, with apricot and soft blush catching a seam in the distant haze. The lower two-thirds soft desaturated slate blue open water with widely spaced small horizontal peach wisps and an elongated faint pool of reflected light. A small pale apricot crescent high in the upper right, a few stars. Left edge far cliffs with soft sienna tips. Dreamlike but dramatically assured, dark blue around the upper left corner to let type sit there.
- [青潮](../assets/world_art/voyage/tide.jpg) — Jade sea under warm mist after rain. Blue-green high atmosphere and deep cool petrol teal in bottom corners, with a narrow muted honey light beyond a succession of low coastal headlands. From the top left upper edge, distant low wind-driven cloud ribbons. The lower two-thirds matte blue-teal open water with fine pale green horizontal lines, a little haze near the edges. No moon. Calm, airy, subtle palette of mist, moss, teal and dusty sunlight.
- [月夜](../assets/world_art/voyage/night.jpg) — Vast midnight inlet beneath a violet-blue celestial sky, indigo-to-aubergine islands fading under lunar haze. In the upper right a modest pale moon with a fine aureole, a few restrained individual pinprick stars, faint pearl-pink fog at the extremely distant horizon. The lower two-thirds are deep violet, slate and indigo open sea with a gentle streak of reflected silver, very subtle ripples. Quiet and contemplative. Avoid science-fiction, neon and dense stars.

## 3. 玩法与难度曲线

6 级从 A1 到 C2 分别有 20、20、40、80、80、160 关。通关本级全部关卡后解锁下一级首关。原有已解锁级别从旧存档迁移。首次进入随机抽取。重玩优先抽正式未通关的变体，有其他候选时避开上一套。续玩保留变体、当前轮、分支和重试次数。失败可不限次重试。

| 级别 | 主题 | NPC 目标语速 | 正式字幕 | 每关变体 | 每套玩家轮数 | 每轮录音上限 |
| --- | --- | --- | --- | ---: | ---: | ---: |
| A1 | 生存口语 | 0.7× | 全句 | 2 | 6 | 5 秒 |
| A2 | 日常事务 | 0.8× | 全句 | 2 | 6–8 | 8 秒 |
| B1 | 维持对话 | 0.9× | 关键词 | 3 | 8 | 12 秒 |
| B2 | 观点交锋 | 1.0× | 情景提示 | 3 | 8 | 15 秒 |
| C1 | 流畅应变 | 1.0× | 默认隐藏 | 3 | 12–15 | 18 秒 |
| C2 | 精准驾驭 | 1.0× | 默认隐藏 | 3 | 15 | 20 秒 |

整体容量为 1,160 套。每套取一条完整游玩路径，合计 13,840 个玩家回应轮次。连同可替代分支共有 14,801 个玩家回应节点和 2,121 条完整路径。专属任务地图根据完成实际场景目标结算，随后可从 **Dialogue stage** 体验对应级别的完整对话。任务时长受探索、重试和语音服务影响。

| 模式 | 操作 | 进度 |
| --- | --- | --- |
| 正式闯关 | 每轮录音、拿到英文转写并通过表达判定 | 星级、变体收集、顺序解锁 |
| 麦克风练习 | 录音并通过英文表达判定，完成场景交付 | 练习成绩 |

## 4. 内容结构与变体约定

内容层级为级别、关卡、变体和对话节点。同关变体共享能力目标，地点、角色、追问和表达示例各自编写。A1/A2 用 NPC 与玩家动作交替的线性数组。B1–C2 用节点图。B1/B2 至少一套带质量分支，C1/C2 每套带分支和适合打断的节点。运行时统一加载为图。

| 对象 | 字段 |
| --- | --- |
| 关卡 | revision 内容版本，level 级别，id 关序，title 标题，objective 能力目标，synonymGroups 同义组，variants 变体 |
| 变体 | id、location、character、theme、difficulty、rounds、dialog、followUp |
| NPC 节点 | speaker、line、audio，图结构另有 next，空值表示终点 |
| 玩家节点 | speaker、expect、hint、example，图结构另有 onPass，可配置 good 与 ok 分支 |
| 判定要求 | minSeconds，groups、phrases、structures、connectors、complexForms、maxSilence 可组合 |
| 短语组 | label 用于反馈，any 至少命中一个短语，followingWords 可要求补充后续词 |

同义组按关卡集中维护。例如名字组支持 My name is、I’m、I am、Call me。多个短语组同时生效。每条完整路径必须与该变体声明的轮数一致，失败留在当前节点，最后由 NPC 收尾。

扩轮内容在原收尾之前接入。A1–A2 练习追问、请求复述和致谢。B1–B2 增加风险、责任人和验证过程。C1–C2 根据具体案例练习检查假设、提出替代行动和限定结论。旧续玩点保留已经通过的轮次和分支，原本等待交付的进度从首个新增回合继续。

## 5. 六级路线与首批台本

[完整关卡目录](../assets/catalog/catalog.json) 收录 400 关题目、目标和 2–3 个情景名。新增内容由 [案例源文件](../content/advanced-cases.tsv) 生成。

| 级别 | 首关 | 综合关重点 |
| --- | --- | --- |
| A1 | 介绍自己 | 回应问候与告别 |
| A2 | 餐厅点餐 | 处理行程变更 |
| B1 | 讲清问题 | 维持多轮对话、确认行动项 |
| B2 | 会议提反对意见 | 回应反驳、形成替代提议 |
| C1 | 缓和紧张 | 应对插话并连续论证 |
| C2 | 谈判斡旋 | 在高压对话中促成行动 |

现有台本包括 A1 的介绍自己、说国籍、问路、买咖啡、问价钱、说时间、说电话、说喜好、说能力、说住址，以及 B2 的会议提反对意见。B2 分为发布排期、预算评审和团队周会，第一轮质量决定接下来是简短追问还是强反驳。 [A1 介绍自己](../assets/resources/levels/A1_01.json) · [A1 说国籍](../assets/resources/levels/A1_02.json) · [A1 问路](../assets/resources/levels/A1_03.json) · [B2 会议提反对意见](../assets/resources/levels/B2_01.json)

每个玩家节点提供英文表达目标及完整例句，内容校验使用该轮规则验证例句。每轮内容验收还需准备一条缺少任务所需信息的样本。复核各变体是否体现相同的练习能力，各分支是否衔接得当。个人身份、地址、电话等练习可使用自选英文名和虚构信息。

## 6. 单关状态与事件

选关 → 选择模式 → 抽取或恢复变体 → 查任务信息 → 走到 NPC 处 → 听录音 → 录音回应 → 判定。失败时给反馈并等待同轮应答。通过时保存结果，按质量选分支并播放下一句。通关需走到局内交付点提交结果，再结算、进入下一关或重玩。

页面切换、音频预载和录音等待使用运行序号隔离过期回调。暂停保存正式续玩状态并结束采集。录音超时自动结束，权限失败在当前回合显示提示。C1+ 的标记节点支持按下接话。答错后以英文反馈说明原因并显示本次听到的内容。玩家可主动重听同一句录音。

每轮的 **What to say** 显示当前表达目标。正式和练习模式的 **Example** 均可直接展开英文示例，包含 NPC 刚报出的金额、当前要确认的方向或本轮案例条件。显示示例时仍通过麦克风录音提交回答。

## 7. 判定系统

先校验时长和有效英文转写。英文分词，直弯撇号统一，按连续词序匹配短语，避免将 right 命中在 bright 内。部分短语要求后续至少一个词。失败反馈优先展示第一项缺失表达。

| 级别 | 表达判定重点 |
| --- | --- |
| A1 | 基础关键词、问答和必要时长 |
| A2 | 关键词与简单结构 |
| B1 | 结构、回应追问，具备采样时检查停顿 |
| B2 | 观点句、礼貌让步、理由、建议、条件表达 |
| C1 | 连接词、连贯、多轮应变与打断 |
| C2 | 按题目配置复杂句式、连接词、多轮应答 |

C2 可按语境配置条件句 if I were、had I known，倒装 never have I、hardly had，虚拟 would have，以及习语 the bottom line、take it with a grain of salt。连接词重复只算一次，允许自然的自我修正。句型命中样本需和所处语境一起验收。

有可信 PCM 或音量包络时，以持续低于阈值的采样窗口占比计算静音比。首批词速仅辅助区分 good 和 ok。内容失败计入重试，空转写、授权失败和服务超时给操作反馈。

| 星级 | 规则 |
| --- | --- |
| 3 星 | 零次内容重试且至少一轮 good |
| 2 星 | 全部通过且重试不超过两次 |
| 1 星 | 全部通过且重试超过两次 |

## 8. 麦克风、转写与权限

默认按住说话，可切换为点按开始和结束。用户选择正式闯关或麦克风练习后请求权限。后台切换和触摸取消结束采集。录音不足 0.5 秒提示多说一会儿。临时文件由平台管理，获得路径时尝试删除，录音与完整转写不写本地存档。A1 报号码关接受连续的阿拉伯数字或英文逐位读法，结算记录命中位数。

微信原生练习采用 16kHz 单声道录音。WechatSI 候选接入由插件管理器负责录音，start 传 en_US，松手调用 stop，onStop 收取英文文本。腾讯示例验证的是小程序，需在目标小游戏 AppID 上验证。浏览器预览支持 Web Speech，英语识别可能经浏览器服务处理。 [腾讯同声传译集成示例](https://github.com/Tencent/Face2FaceTranslator/blob/master/README.md)

## 9. Cocos Creator 工程

| 路径 | 职责 |
| --- | --- |
| assets/scenes/Boot.scene | 启动 Canvas |
| assets/scripts/domain | 关卡模型、图加载、会话状态、判定、存储 |
| assets/scripts/voice | 浏览器与微信适配 |
| assets/scripts/ui | 选关、情景、录音、反馈、结算与设置 |
| assets/resources/levels | 目录和台本 |
| assets/voice_core | 音频生成目标目录 |
| tools、tests | 类型与内容检查、生成工具、回归用例 |

首批用一个场景管理页面状态，台本增多时可按级别拆 Asset Bundle。领域模块可脱离引擎执行验证。

## 10. 核心接口

| 接口 | 行为 |
| --- | --- |
| loadDialog(variant) | 将线性数组与节点图统一为运行时 Graph |
| pickVariant(variants, history) | 随机抽取，优先正式未通关的变体 |
| Session | 按录音结果推进、维护分支、恢复快照、结算 |
| judge(level, sample, expect, groups) | 返回命中短语、通过档次或失败反馈 |
| Voice.capture(limit, onStarted) | 提供当前转写和录音秒数 |
| Progress | 版本存储、每套历史最高星和顺序解锁 |

## 11. UI、布局与动效

竖屏设计基准 750×1334，按可用安全区缩放。主色为 #FF7A59，深蓝 #1F3A5F，亮黄 #FFD23F，底色 #FFF6EE。中文和英文均用平台系统字体。权限、录音、失败、锁定均提供文字状态，颜色承担辅助作用。

| 区域 | 首批规格 |
| --- | --- |
| 选关 | 品牌和设置在顶部，入口卡 670×248，六级标签，每页五关 |
| 单关 | 轮次条 y=303，NPC 面板 (40,395) 尺寸 670×340，操作区 y=1058 |
| 结算 | 当前地点，正式模式显示星级、命中表达和待通关变体 |
| 设置 | 麦克风操作方式、NPC 语音开关、权限入口 |

正式音频无法播放时展示台词。发布动效计划保留 300ms 气泡进入、800ms 开门、250ms 星星弹出、300ms 失败反馈，以及录音波形。可玩关卡显示变体收集点。分支路径展示与选关横向滚动纳入后续 UI 批次。

对话用第一人称舞台构图。场景铺满主体区域，半身 NPC 位于环境前景，姓名和台词贴近角色，操作区保持在底部。换轮更新字幕和控制，保留场景及人物节点。咖啡店用蒸汽，机场用飞行轨迹，街景用飘叶，音乐场景用音符。角色在语音实际播放时做轻微动作，判定通过时点头。录音和转写期间暂停环境动画。浏览器默认采用系统偏好，设置也可减少动效。

## 12. 美术与语音

目标 12–15 张 750×700 背景，覆盖咖啡、机场、酒店、街道、餐厅、办公室、商店、诊所、学校与居家。目标 10–15 个 NPC 头像，按场景复用。当前使用 12 种情景插画与 9 个 NPC 头像，主题色和人物首字母可承担加载反馈。

NPC 建议使用 16kHz 单声道 MP3，命名示例 A1_01_A_1.mp3。使用腾讯云基础语音合成，额度耗尽后通过 Azure Speech 神经网络音色合成。配音由开发工具生成并随包发布。各角色使用固定声线，语速按级别设置，复核发音、缩写、断句、静音和片段 ID。音效覆盖开门、评星、失败、按钮和录音反馈，BGM 规划 3–5 首。

## 13. 存档和续玩

键名 eqg_progress_v1。记录版本、每关变体最佳星、上一变体、设置及一条正式续玩点。解锁从历史星级推导。续玩保存内容版本、当前节点、分支路径、已通过轮次及重试次数。内容节点或判定语义改变时递增 revision，失效快照从该变体首轮重新开始。通关提交最佳星并清理续玩。存储错误时保留会话内进度并提示，存档预算 100 KB。

## 14. 微信接入

以目标 AppID 构建小游戏，在开发者工具配置隐私声明和麦克风能力并进行双平台真机验证。录音、弱网、权限拒绝、重进、空转写和切后台都要覆盖。已获授权的英文识别通过微信插件版本验证后启用。发布后分享用 wx.shareAppMessage，好友榜走开放数据域，显示总星、最高级别与已通关变体。 [Cocos Creator 微信小游戏发布指南](https://docs.cocos.com/creator/3.8/manual/zh/editor/publish/publish-wechatgame.html)

## 15. 性能和包体

主包放启动、目录和首关，级别按需分包。以主包 4 MB 和内容分包 4 MB 为内部预算，按具体 AppID 验证平台限制。超过本地预算的静态音频走 CDN，台本和游戏逻辑本地执行。复用 AudioSource、按关缓存台本，后续做下一轮预取、关卡离开释放、背景图压缩和可视区渲染。 [Cocos Creator 小游戏分包](https://docs.cocos.com/creator/3.8/manual/zh/editor/publish/subpackage.html)

## 16. 变现、增长与验收

激励视频用于选关页的一次跳级试玩，试玩独立于正式解锁。每轮提示免费查看。增长功能包括分享成绩、每周情景挑战、好友排行、限定情景和全三星挑战。全量收集进度以 1,160 套为分母，关卡进度以 400 关为分母。

发布验收覆盖微信 iOS 和 Android、录音两种操作、权限变化、弱网与空结果、前后台管理、反复重试、B2 不同路径、存档恢复、音频听感和顺序解锁。构建后记录首屏时间、主包和分包体积。
