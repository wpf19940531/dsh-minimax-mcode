# MiniMax MCode OAuth for DeepSeek Harness

在 DeepSeek Harness 里用 MiniMax MCode 的设备码 OAuth 登录、查看订阅配额，并直接使用该订阅的模型。 无需填 API Key，也不读取 MCode 的本地配置。

> **非官方社区插件**：本项目不是 MiniMax 或 DeepSeek 官方发布的插件，使用时需要你自己的 MiniMax MCode 订阅；配置使用 MiniMax MCode 的 OAuth 公共客户端接入，请自行确认符合服务条款。仓库默认使用 MIT License。

## 界面截图

![MiniMax MCode 截图：主界面设置页的 OAuth 登录状态与五小时、每周订阅配额](docs/screenshot-settings-quota.png)

登录后，设置页显示账号状态、五小时与每周配额、刷新时间；当会话当前选用 MiniMax MCode 分组的模型时，模型选择器左侧会出现配额读数。

![MiniMax MCode 截图：模型选择器中的四个模型与订阅配额徽标](docs/screenshot-model-picker-quota.png)

模型选择器里的 MiniMax MCode 分组提供四个模型；只有当前模型属于该分组时，模型选择器左侧才显示配额读数，点击后可查看进度条浮层并刷新。

## 使用

1. 启用插件后，打开 **设置 → MiniMax MCode**（插件设置分组里同名条目）。
2. 点击 **登录 MiniMax MCode**。页面会显示一次性设备码和授权链接；在浏览器中打开链接、确认设备码即可。插件会自动完成剩余步骤。
3. 登录后设置页立即显示五小时、每周订阅配额，以及可用时的视频额度。配额每 5 分钟重新获取；也可点击刷新。当会话当前模型属于 MiniMax MCode 分组时，模型选择器左侧会出现配额读数；点击读数会弹出带进度条的浮层，可查看重置时间并手动刷新。切换到其他提供商的模型时该读数自动隐藏。
4. 打开模型选择器，选择 **MiniMax MCode** 分组下的 `MiniMax M4`、`DeepSeek V4.1 Flash`、`MiniMax M3` 或 `MiniMax M3.1 Flash`，然后正常发消息。DeepSeek V4.1 Flash 在接口中的模型 ID 是 `DeepSeek-Flash`。
5. 再次在设置页点击 **退出登录** 可结束本地登录；确认后插件会清除本机凭据并尝试撤销刷新令牌。

## 它会做什么

- 设备授权使用 MiniMax MCode 公共客户端 `mcode-public`、scope `agent.default` 和 PKCE；授权与令牌端点位于 `account.minimax.cn`，配额端点位于 `www.minimaxi.com`。
- OAuth 授权记录仅通过 DSH 的 credentials 服务保存在本机，不会放到插件配置里，也不会通过插件 HTTP 路由返回给页面。刷新令牌用于续期；页面只拿得到登录状态、设备码与配额视图。
- 模型路由是 DSH 的 pi-ai `anthropic-messages` provider，其 base URL 是 `https://agent.minimax.cn/mavis/api/v1/llm`；pi-ai 会在这个地址后追加 `/v1/messages`，所以不要在这里重复写 `/v1`。插件在每次模型请求的 `llm-pi-ai/request-headers` 阶段同步放入 `Authorization: Bearer <当前访问令牌>`。它不设置 `apiKeyEnv`。
- 模型请求与配额查询会把你的令牌发给 MiniMax 服务。插件本身不上传对话或令牌到其他地方。停用插件后模型路由、配额视图和请求头注入都停止，但不会自动删除已有 OAuth 授权。

## 当前限制

- 此版本固定使用中国站（`cn`）的 MiniMax MCode 路由；不支持在设置里切到国际站。
- 令牌到期会被自动提前刷新，配额请求遇到登录过期也会刷新一次并重试。若某个**普通模型请求**才首次发现登录过期，DSH 不会在收到 HTTP 401 后自动重放同一次生成；请等待自动刷新，或打开设置页重新登录后再发一次。
- 列出 MCode 的四个可用模型：MiniMax M4、DeepSeek V4.1 Flash、MiniMax M3 和 MiniMax M3.1 Flash；模型是否可用取决于你的订阅或服务端权限。配置接受 `text`、`image` 输入；MCode 服务另有 video 能力，但当前 DSH pi-ai 配置不接受 video 输入。四个模型都通过 Anthropic 兼容接口的 adaptive thinking（`thinking.type=adaptive` + `output_config.effort`）开放推理强度：`low`、`medium`、`high`、`xhigh`、`max`，默认不指定等级（沿用服务端默认）。不提供关闭思考的 `off` 档：网关要求 M4 与 M3.1 Flash 必须开启思考，M3 的供应商默认也能返回思考内容。
- 订阅档位、积分余额和企业席位等更详细的 membership 信息不在此版本展示；只展示 MCode 配额接口返回的五小时/每周（以及可用时的视频）份额。
- 如果没有已启用的 credentials 服务，插件会在设置页说明不可用，不能登录或恢复授权。

## 安装与卸载

这是一个 DSH bundle。把它作为 GitHub 仓库检出或从 npm 发布后，可用 DSH 的 Plugin Manager 安装；从本仓库本地安装时，指向包含 `package.json` 的插件目录即可。请勿手工改 profile 的 `package.json` 或 `cordis.patch.yml`。

停用或移除 bundle 会一并移除插件及它的 model route。若还要清理已保存的授权，先在设置页退出登录，或在 DSH 的凭据管理中删除 `minimax-mcode/oauth`。

## 验证与开发

- 在项目根目录运行 `node --test minimax-mcode/tests/oauth.test.mjs minimax-mcode/tests/quota.test.mjs minimax-mcode/tests/runtime.test.mjs minimax-mcode/tests/route.test.mjs minimax-mcode/tests/provider-config.test.mjs`。
- `lib/oauth.mjs` 与 `lib/quota.mjs` 无额外依赖，可注入 fetch 与时钟；测试不会调用真实授权或消耗配额。
- 设置页在读取状态失败、等待授权、登录过期、配额请求失败时都有独立提示与安全的重试入口；不会把授权令牌、device_code 或 PKCE verifier 写入日志，页面只显示供用户核对的一次性 user_code。
