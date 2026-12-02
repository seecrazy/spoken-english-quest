# 开发交接

## 项目入口

工程使用 Cocos Creator 3.8.8，入口 `assets/scenes/Boot.scene`。A1、A2、B1、B2、C1、C2 分别有 20、20、40、80、80、160 关。A 级每关 2 套变体，B/C 级每关 3 套。`assets/scripts/domain/asset-layout.ts` 决定场景包。微信含 15 个内容分包、`catalog` 关卡目录、`cast` 角色与共享录音、`world_art` 场内美术，以及 `voice_core` 基础对话录音。

## 任务关入口

`Quest` 按 `missionIds(level, id)` 将 A1-03、A1-04、A1-05 和 B2-01 接到专属任务选择页。其余对话沿用 `fieldPlan` 的公共场地、柜台或办公室布局。默认由第一人称场景展示，设置中可切换到 `FieldMap` 和 `MissionMap` 的俯视界面。地图、热区、问路、问价、订单和会议状态由 `assets/scripts/domain/mission` 维护。

### 第一人称场景

- 咖啡店、街区和会议室由 `isImmersiveMission` 启用较高的第一人称视窗。`MissionGame` 根据互动状态切换单行目标和对话面板，`stage.ts` 同步移动引导与摇杆。`MapSpec.face` 控制入场视线方向。
- `navigation.ts` 以可选的 `works` 字段保存施工告示、转向和地标的确认进度。新街区任务使用 `STREET_WITH_WORKS` 的障碍和热区，旧快照继续使用原地图。施工护栏由 `propMesh` 建模，主建筑沿用原静态网格。`meetingDecision()` 提供 3D 白板标记、指示灯和近距离读数。
- `content/pilot-voices.tsv` 配置三段试玩的专用英文配音。运行 `npm run compile:content` 更新查找表，再运行 `npm run generate:styletts` 和 `python3 tools/prepare-voice-motion.py`。加载时优先采用包内的专用录音，已有通用录音和完整字幕也能支撑任务流程。
- `scenery.ts` 在墙边和家具占位内补候客长椅、陈列、工作台设备和摊棚。沿用原网格的行走边界，静态细节仍并入地图网格。全布局网格的顶点预算由浏览器回归检查。
- `assets/scripts/domain/mission/world-props.ts` 定义主题物件、地图坐标和简短情景表达。普通物件的任务信息由 `Quest` 从活动台本提供。专属地图的取餐号码、库存、证据和审批状态由 `object-readings.ts` 从 `MissionSession` 读取。新增位置时运行全布局可达性测试。
- `stage.ts` 支持投影命中近处物件、分页 **Places** 和 **Notebook**。笔记只保存已发现的物件 ID，存储键前缀为 `eqg_scene_notes_v1:`，按地图或变体分开。打开笔记会重新读当前状态。取物动作仍以当前物理位置和任务状态校验。接触后目标变化时，点击 **Guide** 会记住新目标并在动作结束后出发。`props-art.ts` 按功能构建低面数交互模型。

- `assets/scripts/domain/mission/first-person.ts` 负责连续位移、碰撞半径、引导、交互范围、视野反馈和声像。路径预览按当前格和目标缓存，自动引导使用同一条路径并在转弯时减速。3D 专属场景的每次跨格同步给原任务状态机。`assets/scripts/ui/first-person/stage.ts` 用实际镜头朝向判断准星焦点，自动引导中绘制地面标记。已进入的专属场景对话由 **Replay** 显式重听。
- `forms.ts` 维护人物比例、建筑模数，以及轮廓截面、倒角、环口和任意方向网格所需的几何计算。`scenery.ts` 和 `meshes.ts` 将家具与建筑组合成单一静态网格，并生成每个房间一张 64×64 光照贴图。人物受窗光、点光与环境补光照明。`stage.ts` 在进入 3D 场景时应用天空和地面反射色，退出时恢复环境光与距离雾状态。角色标准材质由 `assets/resources/first-person/visitor.mtl` 显式导入，以便 Cocos 打包对应着色器。浏览器测试验证各布局静态网格的顶点预算。
- `people.ts` 构建 NPC、第一人称手和手持道具，口型与 NPC 播放状态联动。`fixtures.ts` 组装柜面托盘、任务台和带铰链门扇，取货与递杯使用共用的商品网格尺寸。空气、蒸汽、接触粒子和路径标记各自复用网格。持续低帧率时关闭点光源与粒子，并减少显示的路径标记数。60 FPS 是引擎目标，低端设备的实际帧率需要在微信真机采样。 [3D 资产造型规范](GAMEPLAY.md#3d-资产造型规范)
- `spatial-audio.ts` 通过 Web Audio 或微信提供的 WebAudioContext 合成环境音与材质脚步。环境循环首尾交叉淡化，有明显距离或角度变化时才更新声像参数，语音播放和录音流程中降低环境声。单次有效交互产生一次短震动。浏览器验证 Web Audio 节点与模拟振动接口，微信真机另行验收。
- `assets/scripts/domain/mission/performance.ts` 维护落脚相位、交互曲线与重音动作。`stage.ts` 的接触帧提交动作，`people.ts` 通过腰、肩、肘、头部和眼睛的独立枢轴执行。动作在接触前随场景挂起取消。接触后的完成状态由原任务存档处理。
- 配音替换后运行 `python3 tools/prepare-voice-motion.py`。工具通过 FFmpeg 分析 40 毫秒音频能量帧并生成 `first-person/voice-motion.json`，记录主重音、间隔至少 320 毫秒的口型重音和至少 200 毫秒的停顿。`Quest` 使用实际播放时间驱动动作，备用配音使用实际加载的录音标识。
- `assets/scripts/domain/mission/expression.ts` 维护六套表情、头部角度和动作节奏。普通台本可用 NPC 节点的 `expression` 覆盖默认选取，许可值为 `calm`、`curious`、`friendly`、`serious`、`sad`、`surprised`。默认按实际口播台词选择。A1-16 的两个开场在内容生成器中指定了表情，已生成的录音无需替换。

- `maps.ts` 定义每张地图的可行走区域、出生点、角色热区及 `variant`。`variant` 决定关卡入口和可复用的原台本语音。`navigation.ts` 负责问路、复述、地标和到达。`shopping.ts` 负责价格、数量、预算、付款和取货。
- 练习与正式任务都只接收麦克风识别结果。普通对话的 **Hint** 显示 `hint`，**Example** 展开节点的 `example`。专属任务用当前世界状态的 `guidance()` 生成目标和例句。普通对话和专属任务的提示均可免费查看。独立完成是专属地图部分三星目标的条件，专属地图只在展开例句时记录提示使用。玩家在走近角色后听 NPC 语音，随后用麦克风作答。没有识别服务时入口说明设备限制。
- `content/basic-follow-ups.tsv` 定义 A1、A2 每套变体的追加问题和关键词。更新后运行 `npm run compile:content`。`npm run check:content` 检查每条路径上的例句是否重复，按每分钟 120 个英文词估算能否在录音时限内读完，并调用正式判定。`npm run test:runtime` 遍历所有分支，另外验证用 Example 完成七张专属地图的口语步骤。追问使用共享录音时，计划问题会显示在字幕主区域。
- 咖啡订单确认接受肯定回答或完整复述。修改字段时保留草稿等待再次确认。相同音频不会在重试中自动连播，可主动点 Replay。[Heard] 转写回显保存在当前界面内存中，切换互动时清除。
- `eqg_tasks_v1` 按专属地图和模式保存位置、世界快照、制作进度和任务最佳星数。正式任务成绩同时写入该变体的主线榜。`eqg_progress_v1` 的数据版本为 2，读取旧版统计并保留原已开放级别。普通场景在完成语音后可以保存待交付状态，重新进入后再交付计分。
- 回归用例位于 `tests/mission.test.mjs`。验证地标门槛、购物预算、重复付款、杯子权属、两条会议路线和快照恢复。 [场景任务玩法设计](GAMEPLAY.md)

### 社区咖啡店美术和动作

`assets/scripts/ui/mission/cafe-stage.ts` 绘制建筑与地板，并根据同一张订单更新小票、咖啡机、门和取餐灯。`map-view.ts` 调度走路、起脚、错单反应和杯子转交。角色、桌椅和小物分别从 `assets/cast/cafe/` 异步加载，沿用 `cast` 分包。图集由内置 imagegen 生成，裁切成 11 张透明 PNG，玩家拆成身体和两只靴子。正式练习仍复用已生成的台词录音，操作音效复用现有文件。

<details>
<summary>内置 imagegen 原始提示词</summary>

**家具精灵**

```text
Use case: stylized-concept. Asset type: transparent six-part furnishing spritesheet for a premium vertical 2.5D cozy café game. Generate precisely six SEPARATE object cutouts using an evenly aligned three columns by two rows grid on one 1536x1024 canvas; preserve clear transparent gutters so a developer can slice exact equal grid cells. Each silhouette occupies at most 78% of its respective cell, centered, no common background, all six assets integrated with the same near-front orthographic 55 degree top-down viewing angle from the south, no rotational diagonal or isometric diamond footprint. Row one left: professional retro two-head espresso machine in faded ivory and brass with teal side panels, with one handle and coffee cups atop. Row one middle: a glass-bottom café bakery display with croissants and cookies on walnut base, rounded cream trim; front and top visible. Row one right: a freestanding low café table with visibly round polished walnut top, two upholstered dark teal chairs touching the table at left and right, a ceramic plate on the table. Row two left: an upright indoor bushy potted olive tree, wide terracotta ceramic planter, visible leaves in loose clusters. Row two middle: a vintage outdoor green-painted low two-seat bench, light wood slats; sit level orthogonal facing our camera. Row two right: a walnut café pickup tray with empty center and a square dark teal napkin, brass rim, NO drink on tray. Style: polished commercially produced cozy town videogame prop art with graphic, hand-painted rounded shapes, precise silhouettes, light material microtexture, soft local occlusion and golden sunlight from upper left, heroic craft level with jewel tones. Warm walnut #754934, dark pine #284941, teal #417B73, ivory #F6DDB0 and subtle burnt orange. No text, no lettering, no floor, no wall, shadows very small directly under the assets, no UI, no outlines on cell borders. True alpha transparency and assets fully visible, no pose cropped. Render only the sprite atlas.
```

**角色精灵**

```text
Use case: stylized-concept; Asset type: 2D game character cutouts on a single transparent sprite sheet. Exactly THREE isolated full-body characters side by side in THREE EQUAL COLUMNS of a 1536x1024 landscape canvas, each fully contained in their own equal cell, feet below waist and in view and around 140px of clear transparent outer padding. All characters face the foreground and stand upright, hands resting near body, in the same orthographic top-down 42-degree side view like polished 2.5D cozy videogame actors. Left: playable young adult with dark espresso short wavy hair, earthy burnt coral chore jacket, ivory shirt, charcoal blue rolled jeans, brown chelsea boots, small cinnamon crossbody satchel, warm tan skin. Center: young adult woman NPC barista Lily, warm beige skin, dark brown hair neatly tied back, dark pine apron over a cream rolled-sleeve shirt and caramel skirt, brown boots. Right: Avery, young adult woman waiting outside, medium brown skin, thick dark curls, heather plum cardigan, light chambray jeans, ivory sneakers, looking patient and cheerful. Premium stylized miniature figurines, expressive warm faces, lovely silhouettes read at 52 pixels tall, no black outlines, costume folds and hand-painted diffuse materials match an intimate walnut and teal European corner coffee shop. Very important: the negative space past the exact silhouette of each character is FULLY TRANSPARENT alpha zero, do not render paper, checkerboard, noise, shadows under feet or other environmental elements. No style text, captions, collage dividers or accessories off-body. This is a game asset to layer over the world.
```

</details>

### 全关卡场内美术

`assets/world_art/people` 放置七位新增的透明全身角色。`assets/world_art/props` 放置 18 个透明道具。玩家、Lily 和 Avery 沿用咖啡店中已有的同一套精灵。共用布局按 13 个主题设置地板、场地陈设和提交点，并按底边位置渲染人物和家具，使移动时的前后遮挡随站位变化。专属地图用各自的固定陈设层和交互物品层。角色说话状态由实际语音播放和录音状态驱动。场地美术由 `placeWorldSprite` 通过独立分包按需加载，步行网格由地图域定义。

<details>
<summary>全关卡美术的内置 imagegen 原始提示词</summary>

**人物精灵**

```text
Use case: stylized-concept. Asset type: single production sprite atlas for seven distinct adult characters in an original polished cozy English-learning adventure game. A 1536 by 1024 sheet divided exactly into four equal columns and two equal rows with wide genuinely fully transparent gutters and all silhouettes fully inside individual cells. Row 1 from left: Tom, warm light skin, dark side-parted hair, slate-blue field jacket and chinos; Maya, tan skin, black bob, gold cardigan and moss trousers; Morgan, deep brown skin, close hair, forest-teal airport vest and navy trousers; Sam, light beige skin, slightly wavy short hair and round glasses, sky-blue clerk shirt and navy chinos. Row 2 from left: Priya, medium brown skin, dark low braid, plum blouse with soft lilac jacket, charcoal trousers; Alex, warm olive skin, short brown curls, olive jacket and cream sneakers; Jordan, medium tan skin, dark wavy hair and short beard, warm rust office blazer and slate trousers; leave the eighth tile completely empty. Full figures, natural upright standing, toes visible, top of head visible, relaxed arms. Higher-than-eye-level, orthographic view from the front at about 35 degrees downward, all seven in consistent three-head-tall compact game proportions with larger readable faces and strong costume silhouettes. Same hand-painted dimensional style, subtle outlines and a limited warm walnut and teal cozy storybook video game palette. Soft key light from upper left, clean silhouette edges, detail designed for icons under 75 pixels tall. No floor, no shadows outside the exact outline, no noise in the transparent areas, no lettering, no labels, no weapons, no background, no grid lines, no decorative extras. Export with genuine fully clear alpha-zero transparency between figures.
```

**家具与道具**

```text
Use case: stylized-concept. Asset type: 4-column by 3-row transparent production props atlas, 1536x1024, for a premium cozy top-down adventure game. Twelve isolated assets with a transparent gutter of at least 24 pixels around every cell, each centered and completely inside its exact equal-size cell; no overlapping, no shared backdrop, no shadows outside silhouettes. Common view is an orthographic high front three-quarter view, 55 degrees down from horizontal; fronts along a single horizontal axis with no diagonal isometric rotation. Row 1: 1 elegant wide café checkout counter, cream quartz top and vertical pine-green slats, empty top; 2 warm walnut meeting table with two cream papers resting flat and a small leafy planter on one end, no chairs; 3 blue-green curved information desk with a slim brass plaque without letters; 4 medium vintage framed notice board, pinned ivory pages with illegible drawn strokes. Row 2: 5 closed cardboard takeaway box with green band; 6 warm ivory disposable coffee cup with burnt-red paper sleeve and opaque lid; 7 cold translucent cup with teal paper sleeve and bright visible square ice under clear lid; 8 cream clipboard with pale blank paper, gold clip and ink pen. Row 3: 9 reusable sienna grocery canvas bag with green apples visible; 10 glass water bottle with soft teal label and ivory cap; 11 low cobalt electronics shelf with small tidy pastel boxes; 12 wooden two-bin open fruit display with yellow apples and green leaves. Hand-painted 2.5D polished cozy indie game prop style, high material craft, clean readable silhouettes, stylized cozy geometry, restrained warm walnut, forest-teal, brass and parchment palette, soft daylight. NO lettering, legible text, characters, glyphs, outline boxes or mockups. True alpha-zero transparency outside the exact item silhouettes.
```

**场地装饰**

```text
Use case: stylized-concept. Asset type: isolated 3-column by 2-row production environment spritesheet, 1536 by 1024, for a cozy 2.5D high-angle game map. Each sprite occupies its own exact grid cell, all have alpha-zero transparent gutters at least 28px wide, no shared scene or floor. Orthographic front view with a slight downward view matching a top-down scene; all ledges face the same way. Top row left: a dark pine double glass door in a porcelain and brass frame with soft reflections, closed as an isolated storefront door unit. Top row middle: wide recessed airport departures board with midnight-blue framed stripes, faint small cream line markers and a few golden status lights, all blank of letters or numbers. Top row right: a cream and burnt-red striped awning over a dark teal timber bakery hatch, no writing. Bottom row left: clean satin silver two-panel elevator doors in a blue-green narrow frame with a tiny blank amber lamp above. Bottom row middle: a warm medium-oak waist-high bookcase, neatly filled with restrained colorful book spines and one cream horizontal book, no writing. Bottom row right: a teal metal clinic supply cabinet with translucent upper glass panels, ivory sample boxes and a handle, professional neutral medical furnishing. Premium hand-painted stylized game art with restrained materials, strong silhouettes, amber lighting from upper left and simple shapes that read under 96px tall. No shadows beyond each silhouette, no scene, no characters, no type, no labels, no UI, true transparent outside each sprite.
```

</details>

## 内容和语音

- NPC 录音由 `npm run generate:styletts` 统一生成。通过 `EQG_STYLETTS_URL` 或 `--url` 指定 StyleTTS2 Gradio 地址。工具按台词、预设音色和语速共享录音，在 `build/styletts-cache` 保存可续用的 WAV 与 MP3。常用台词与试玩短句放在小型语音分包中，其余录音按字节分包。输出为 `assets/voice_npc_*` 和 `assets/resources/npc-voices.json`。提交新的语音资源前运行 `python3 tools/prepare-voice-motion.py` 和 `npm run check:content -- --require-audio`。
- `content/*.tsv` 保存 109 关原始提纲、70 组进阶情景案例及扩轮提问。`npm run compile:content` 重建 389 个 JSON 台本并更新 11 个手写台本的轮数及扩轮配置。扩轮描述由 `follow-ups.ts` 展开并插入原结尾之前。已存在的节点 ID 保持可识别，版本 1 续玩点会迁移到版本 2。
- 台本改动时执行 `npm run check:content` 和 `npm run test:runtime`。前者检查每轮参考句和录音资源，后者从音频结束事件逐步驱动真实状态机，覆盖 2,122 条完整路径的重试、续玩、评分及解锁。`npm run test:browser` 额外验证实际构建输出、全部资源包及触控口语流程。
- `voice-lines.ts` 负责配音回退。扩展台本的 `recorded` 指向同角色、同英文台词的云端录音，或 `cast/voice` 内的完整短句。简报单独提供情景事实。`node tools/prepare-voice-cues.mjs` 从已有录音重建短句。
- Web 和微信构建会跳过已由共享语音分包接管的旧录音。`npm run generate:audio` 仍可维护旧的腾讯云或 Azure Speech 录音。口型和字幕继续使用原台词 ID。
- 新增扩轮提问使用 `follow-up-prompts.tsv`，已有录音回退来自 `follow-up-recorded.tsv`。专属录音缺失时，字幕显示听到的录音和具体英文任务，麦克风与判定照常工作。
- 俯视模式的场景图和 NPC 头像在 `assets/world_art/illustrations`，平台图标在 `content/brand/app-icon.png`，分享卡在 `platform/wechat/share.jpg`。

## 场景动效

所有台本的 `theme` 都映射到 `assets/scripts/ui/scene-motion.ts` 的场景图与环境效果。使用 Cocos 遮罩、Sprite 和 Graphics 合成环境、角色及光影。对话换轮时只重绘字幕与操作层。新增主题需配置插画及小动效。玩家录音和判定期间暂停环境动画。旧存档沿用浏览器的减少动态效果偏好，用户在设置中切换后优先使用设备上的游戏设置。

### 角色立绘

使用内置 imagegen。参考原有九人角色图，提示词保留身份、发型、服装与暖色 3D 绘本质感，要求正面平视镜头、头部到胸口、真实透明背景。主图为 3×3 可切片图集，Avery 使用原头像单独生成并补齐。九张 PNG 已纳入 `assets/cast/`，由各角色英文名匹配。原小头像用作角色资源加载失败时的备用图。

## 构建和平台接入

使用 `npm run build:web`、`npm run build:wechat`。微信脚本在 Cocos 构建后写入分包映射、开放数据域和平台配置，检查主包及总包体积。 [Cocos Creator 小游戏分包](https://docs.cocos.com/creator/3.8/manual/zh/editor/publish/subpackage.html)

按目标微信小游戏配置以下开发环境变量。使用真实 AppID 时须在公众平台开通相应能力。

| 配置 | 用途 |
| --- | --- |
| `EQG_WECHAT_APP_ID` | 目标微信小游戏 AppID |
| `EQG_WECHAT_SI_VERSION` | 目标小游戏获准的 WechatSI 插件版本 |
| `EQG_WECHAT_RANKINGS=1` | 启用开放数据域好友星级榜与变体收集榜 |
| `EQG_WECHAT_REWARD_AD_UNIT` | 启用激励广告与跳级试玩 |

好友数据只在开放数据域绘制。广告奖励在完成观看后提供，跳级试玩独立结算。日访问、周挑战和收集成就走版本化本地存档，旧存档中的提示券字段继续兼容读取。正式通关只更新对应关卡进度或周挑战进度。

本机微信开发者工具 CLI 服务端口关闭，环境未提供目标小游戏的配置。平台包已构建，正式微信验收仍需真实 AppID 和 iOS/Android 设备。检查麦克风隐私、权限拒绝与恢复、英文识别、广告关闭回调、好友云数据、分享打开指定关卡、子包下载和断网。腾讯 WechatSI 原始示例的宿主是小程序，小游戏适用性须以目标 AppID 实测。 [腾讯微信同声传译示例](https://github.com/Tencent/Face2FaceTranslator/blob/master/README.md) · [微信开发者工具命令行](https://developers.weixin.qq.com/miniprogram/dev/devtools/cli.html)
