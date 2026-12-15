window.__ModuleLoader__.load({
  id: 'dsh-minimax-mcode',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useEffect, useRef, useState, useCallback } = React;
    const NS = 'minimax-mcode-ui';
    const BASE = '/plugins/minimax-mcode';
    const WAIT_MS = 2000;
    const IDLE_MS = 60000;
    const ACTION_TIMEOUT_MS = 45000;
    const zh = {"nav":"MiniMax MCode","title":"MiniMax MCode OAuth","subtitle":"登录 MiniMax MCode 账号，查看 OAuth 授权状态与订阅配额。","refresh":"刷新","refreshing":"刷新中…","loading":"正在读取状态…","retry":"重试","close":"关闭","region":"登录区域","regionCn":"中国站","regionEn":"国际站","login":"登录 MiniMax MCode","loggingIn":"正在发起登录…","loggedOutTitle":"尚未登录","loggedOutDescription":"使用当前配置的登录区域，生成一次性设备码，并在浏览器中完成授权。","pendingTitle":"等待设备授权","pendingDescription":"请打开下方链接并确认设备码，授权完成后本页会自动更新。","userCode":"设备码","copyCode":"复制设备码","codeCopied":"已复制","openLink":"打开授权页面","noLink":"请将设备码输入到 MiniMax 的授权页面。","expiresIn":"有效期","expiresUnitSeconds":"{seconds} 秒","expiresUnitMinutes":"{minutes} 分钟","expiresUnitHours":"{hours} 小时","waiting":"等待授权结果…","cancelLogin":"取消登录","cancelling":"正在取消…","loggedInTitle":"已登录","reauthTitle":"需要重新授权","reauthDescription":"当前凭证不可用，请重新登录 MiniMax MCode。","relogin":"重新登录 MiniMax MCode","logout":"退出登录","logoutConfirmTitle":"确认退出 MiniMax MCode？","logoutConfirmDescription":"退出后会清除本机保存的授权，配额将暂时不可用。","logoutConfirm":"确认退出","logoutCancel":"取消","loggingOut":"正在退出…","quotaTitle":"订阅配额","quotaEmpty":"暂无配额数据","quotaFetching":"正在获取配额…","quotaRefreshing":"正在刷新配额…","quotaStale":"配额数据来自 {time}","quotaUpdated":"更新于 {time}","fiveHour":"5 小时配额","weekly":"每周配额","video":"视频配额","remaining":"{percent}%","unlimited":"不限量","resetsAt":"重置时间 {time}","quotaUnavailable":"配额暂不可用","errorTitle":"请求失败","errorGeneric":"操作失败，请稍后重试。","errorNetwork":"网络连接失败，无法连接 MiniMax MCode 服务；请检查网络后重试。","errorExpired":"登录授权已过期或无效，请重新发起 MiniMax MCode 登录。","errorRateLimited":"请求过于频繁，请稍后重试。","errorCancel":"登录已取消。","errorTimeout":"请求超时。操作可能仍在后台处理，请稍后刷新状态再试。","errorRegion":"登录区域无效，请重新选择。","errorUnknown":"操作未完成（错误码：{code}）。","lastLoginError":"上次登录失败：{code}","credentialError":"凭证读取失败：{detail}","dockFiveHour":"5h {value}","dockWeekly":"周 {value}","dockFiveHourShort":"5h","dockWeeklyShort":"周","dockUnlimited":"不限量","dockTitle":"MiniMax MCode 配额","dockUnknown":"—","secondsAgo":"{n} 秒前","minutesAgo":"{n} 分钟前","hoursAgo":"{n} 小时前","unnamed":"MiniMax MCode","authenticated":"已授权","errorReauth":"授权已失效，请重新登录 MiniMax MCode。","errorQuotaRateLimited":"配额查询被限流，请稍后重试；不影响当前登录。","errorQuotaHttp":"配额服务请求失败，请稍后重试；不影响当前登录。","errorQuotaApi":"配额服务暂时不可用，请稍后重试；不影响当前登录。","errorMalformed":"服务返回的数据格式异常，请稍后重试。","errorAborted":"请求已取消，请重试。","quotaFetchFailed":"配额获取失败","remainingCount":"剩余 {count} / {total} 条","remainingPercentValue":"剩余 {percent}%","errorHttp":"MiniMax 服务请求失败，请稍后重试。","errorApi":"MiniMax 服务暂时不可用，请稍后重试。","errorRevokeFailed":"本机登录已清除，但未能确认远端授权已撤销。若担心令牌仍有效，请在 MiniMax 账号的授权管理中移除该授权。","errorCredentialDeleteFailed":"本机凭据记录未能删除。请重启 DSH，确认仍为已登录后再次退出，或在凭据管理中删除 minimax-mcode/oauth。","reauthBadge":"登录已过期","quotaBrand":"MCode","dockVideoShort":"视频","quotaRefreshHint":"重新读取订阅配额"};
    const en = {"nav":"MiniMax MCode","title":"MiniMax MCode OAuth","subtitle":"Sign in to your MiniMax MCode account to check OAuth status and subscription usage.","refresh":"Refresh","refreshing":"Refreshing…","loading":"Reading status…","retry":"Retry","close":"Close","region":"Sign-in region","regionCn":"China","regionEn":"International","login":"Sign in to MiniMax MCode","loggingIn":"Starting sign-in…","loggedOutTitle":"Not signed in","loggedOutDescription":"Generate a one-time device code for the configured sign-in region, then authorize it in your browser.","pendingTitle":"Waiting for device authorization","pendingDescription":"Open the link below and confirm the device code. This page updates automatically when you finish.","userCode":"Device code","copyCode":"Copy device code","codeCopied":"Copied","openLink":"Open sign-in page","noLink":"Enter this device code on the MiniMax authorization page.","expiresIn":"Expires in","expiresUnitSeconds":"{seconds} seconds","expiresUnitMinutes":"{minutes} minutes","expiresUnitHours":"{hours} hours","waiting":"Waiting for authorization…","cancelLogin":"Cancel sign-in","cancelling":"Cancelling…","loggedInTitle":"Signed in","reauthTitle":"Authorization required again","reauthDescription":"Your current credentials are unavailable. Sign in to MiniMax MCode again.","relogin":"Sign in again","logout":"Sign out","logoutConfirmTitle":"Sign out of MiniMax MCode?","logoutConfirmDescription":"Signing out removes the authorization stored on this machine and quota data will be unavailable.","logoutConfirm":"Sign out","logoutCancel":"Cancel","loggingOut":"Signing out…","quotaTitle":"Subscription quota","quotaEmpty":"No quota data yet","quotaFetching":"Fetching quota…","quotaRefreshing":"Refreshing quota…","quotaStale":"Quota data from {time}","quotaUpdated":"Updated {time}","fiveHour":"5-hour quota","weekly":"Weekly quota","video":"Video quota","remaining":"{percent}%","unlimited":"Unlimited","resetsAt":"Resets at {time}","quotaUnavailable":"Quota unavailable","errorTitle":"Request failed","errorGeneric":"The operation failed. Please try again.","errorNetwork":"Could not reach the MiniMax service. Check your connection and try again.","errorExpired":"Your MiniMax MCode authorization has expired or is invalid. Start sign-in again.","errorRateLimited":"Too many requests. Please try again shortly.","errorCancel":"Sign-in cancelled.","errorTimeout":"The request timed out. The operation may still finish in the background; refresh the status before trying again.","errorRegion":"That sign-in region is invalid. Choose another region.","errorUnknown":"The operation did not complete (error: {code}).","lastLoginError":"Last sign-in failed: {code}","credentialError":"Could not read credentials: {detail}","dockFiveHour":"5h {value}","dockWeekly":"Week {value}","dockFiveHourShort":"5h","dockWeeklyShort":"Week","dockUnlimited":"Unlimited","dockTitle":"MiniMax MCode quota","dockUnknown":"—","secondsAgo":"{n}s ago","minutesAgo":"{n}m ago","hoursAgo":"{n}h ago","unnamed":"MiniMax MCode","authenticated":"Authorized","errorReauth":"Your authorization expired. Sign in to MiniMax MCode again.","errorQuotaRateLimited":"The quota service is rate limited. Try again shortly; your sign-in is still valid.","errorQuotaHttp":"The quota service request failed. Try again shortly; your sign-in is still valid.","errorQuotaApi":"The quota service is temporarily unavailable. Try again shortly; your sign-in is still valid.","errorMalformed":"The service response was not in the expected format. Please try again shortly.","errorAborted":"The request was cancelled. Please try again.","quotaFetchFailed":"Could not fetch quota","remainingCount":"{count} / {total} remaining","remainingPercentValue":"{percent}% remaining","errorHttp":"The MiniMax service request failed. Please try again shortly.","errorApi":"The MiniMax service is temporarily unavailable. Please try again shortly.","errorRevokeFailed":"Local sign-in was cleared, but remote authorization revocation could not be confirmed. If you are concerned the token is still active, remove this authorization in your MiniMax account.","errorCredentialDeleteFailed":"The local credential record could not be removed. Restart DSH, check whether you are still signed in, then sign out again, or delete minimax-mcode/oauth in credential management.","reauthBadge":"Sign-in expired","quotaBrand":"MCode","dockVideoShort":"Video","quotaRefreshHint":"Fetch the subscription quota again"};
    const LOGO = "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"36\" height=\"36\" viewBox=\"0 0 36 36\" fill=\"none\"><defs><linearGradient id=\"mmx-bg\" x1=\"3\" y1=\"2\" x2=\"33\" y2=\"34\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#5B8CFF\"/><stop offset=\"0.55\" stop-color=\"#7A5CFF\"/><stop offset=\"1\" stop-color=\"#D44DFF\"/></linearGradient><linearGradient id=\"mmx-ink\" x1=\"8\" y1=\"7\" x2=\"28\" y2=\"29\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#FFFFFF\"/><stop offset=\"1\" stop-color=\"#E9E4FF\"/></linearGradient></defs><rect x=\"1.5\" y=\"1.5\" width=\"33\" height=\"33\" rx=\"9\" fill=\"url(#mmx-bg)\"/><rect x=\"1.5\" y=\"1.5\" width=\"33\" height=\"33\" rx=\"9\" stroke=\"#FFFFFF\" stroke-opacity=\"0.28\" stroke-width=\"1\"/><path d=\"M8.5 25.8V13.2c0-1.26 1.53-1.9 2.42-1.02l5.04 4.9c.56.56 1.5.56 2.08 0l5.04-4.9c.89-.88 2.42-.24 2.42 1.02v12.6\" stroke=\"url(#mmx-ink)\" stroke-width=\"3.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M12.1 9.4h2.1M21.8 9.4h2.1\" stroke=\"#FFFFFF\" stroke-opacity=\"0.9\" stroke-width=\"1.7\" stroke-linecap=\"round\"/><circle cx=\"28.6\" cy=\"8\" r=\"2.3\" fill=\"#FFFFFF\"/><circle cx=\"28.6\" cy=\"8\" r=\"1.05\" fill=\"#7A5CFF\"/></svg>";
    const CSS = ".mmx-ui{box-sizing:border-box;width:100%;max-width:760px;margin:0 auto;padding:8px 4px 36px;color:var(--dsw-alias-label-primary);font-size:14px;line-height:1.55}\n.mmx-ui *,.mmx-ui *::before,.mmx-ui *::after{box-sizing:border-box}\n.mmx-ui .mmx-h{display:flex;align-items:flex-start;justify-content:space-between;gap:18px;margin-bottom:22px}\n.mmx-ui .mmx-brand{display:flex;align-items:center;gap:14px;min-width:0}\n.mmx-ui .mmx-logo{display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto;width:44px;height:44px;border-radius:13px;overflow:hidden}\n.mmx-ui .mmx-logo svg,.mmx-ui .mmx-cardicon svg{display:block;width:100%;height:100%}\n.mmx-ui .mmx-title{margin:0;font-size:22px;line-height:1.3;font-weight:650;color:var(--dsw-alias-label-primary)}\n.mmx-ui .mmx-sub{margin:5px 0 0;max-width:530px;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:1.6}\n.mmx-ui .mmx-card{position:relative;padding:22px;margin-top:16px;background:var(--dsw-alias-card-fill);border:1px solid var(--dsw-alias-border-l2);border-radius:18px}\n.mmx-ui .mmx-cardhead{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px 14px;margin-bottom:16px}\n.mmx-ui .mmx-cardtitle{display:flex;align-items:center;gap:9px;margin:0;font-size:15px;line-height:1.4;font-weight:650;color:var(--dsw-alias-label-primary)}\n.mmx-ui .mmx-cardicon{display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;border-radius:8px;overflow:hidden;background:var(--dsw-alias-bg-skeleton);color:var(--dsw-alias-label-secondary)}\n.mmx-ui .mmx-state{display:inline-flex;align-items:center;gap:7px;padding:4px 10px;border-radius:999px;font-size:12px;line-height:1.5;font-weight:600;background:var(--dsw-alias-bg-skeleton);color:var(--dsw-alias-label-secondary);white-space:nowrap}\n.mmx-ui .mmx-state[data-tone=success]{color:var(--dsw-alias-state-success-primary)}\n.mmx-ui .mmx-state[data-tone=warning]{color:var(--dsw-alias-state-warn-primary)}\n.mmx-ui .mmx-state[data-tone=business]{color:var(--dsw-alias-state-business-primary)}\n.mmx-ui .mmx-dot{width:6px;height:6px;border-radius:50%;background:currentColor;flex:0 0 auto}\n.mmx-ui .mmx-skel{display:grid;gap:10px}\n.mmx-ui .mmx-skel span{display:block;height:15px;border-radius:7px;background:var(--dsw-alias-bg-skeleton);animation:mmx-pulse 1.5s ease-in-out infinite}\n.mmx-ui .mmx-ui .mmx-skel span:nth-child(1){width:38%}.mmx-ui .mmx-skel span:nth-child(3){width:70%}\n@keyframes mmx-pulse{0%,100%{opacity:.45}50%{opacity:.95}}\n.mmx-ui .mmx-desc{margin:7px 0 0;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:1.7;max-width:620px}\n.mmx-ui .mmx-actions{display:flex;align-items:center;flex-wrap:wrap;gap:10px;margin-top:18px}\n.mmx-ui .mmx-btn{appearance:none;display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:34px;padding:7px 14px;border-radius:10px;border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;font-weight:550;line-height:1.3;cursor:pointer}\n.mmx-ui .mmx-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);border-color:var(--dsw-alias-border-l3)}\n.mmx-ui .mmx-btn:focus-visible,.mmx-ui .mmx-seg button:focus-visible,.mmx-ui .mmx-link:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:3px}\n.mmx-ui .mmx-btn:disabled{opacity:.5;cursor:not-allowed}\n.mmx-ui .mmx-btn.primary{background:var(--dsw-alias-button-primary-fill);border-color:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground)}\n.mmx-ui .mmx-btn.primary:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover);border-color:var(--dsw-alias-button-primary-hover)}\n.mmx-ui .mmx-btn.danger{color:var(--dsw-alias-state-error-primary)}\n.mmx-ui .mmx-btn.solid{background:var(--dsw-alias-state-error-primary);border-color:var(--dsw-alias-state-error-primary);color:var(--dsw-alias-label-primary-foreground)}\n.mmx-ui .mmx-iconbtn{width:34px;min-width:34px;padding:0}\n.mmx-ui .mmx-iconbtn svg{width:15px;height:15px}\n.mmx-ui .mmx-spin svg{animation:mmx-spin .9s linear infinite}\n@keyframes mmx-spin{to{transform:rotate(360deg)}}\n.mmx-ui .mmx-region{margin-top:18px;padding-top:16px;border-top:1px solid var(--dsw-alias-border-l2)}\n.mmx-ui .mmx-label{margin:0 0 9px;color:var(--dsw-alias-label-secondary);font-size:12px;font-weight:600;letter-spacing:.02em}\n.mmx-ui .mmx-seg{display:inline-grid;grid-template-columns:1fr 1fr;gap:4px;padding:3px;border:1px solid var(--dsw-alias-border-l2);border-radius:11px;background:var(--dsw-alias-bg-skeleton)}\n.mmx-ui .mmx-seg button{appearance:none;border:0;border-radius:8px;padding:6px 16px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;font-weight:550;cursor:pointer}\n.mmx-ui .mmx-seg button[aria-pressed=true]{background:var(--dsw-alias-card-fill);color:var(--dsw-alias-label-primary)}\n.mmx-ui .mmx-seg button:hover:not(:disabled){color:var(--dsw-alias-label-primary)}\n.mmx-ui .mmx-alert,.mmx-ui .mmx-warn{display:flex;align-items:flex-start;flex-wrap:wrap;gap:8px 10px;margin-top:14px;padding:10px 12px;border-radius:10px;color:var(--dsw-alias-state-warn-primary);background:var(--dsw-alias-bg-skeleton);font-size:12px;line-height:1.6;overflow-wrap:anywhere}\n.mmx-ui .mmx-alert{color:var(--dsw-alias-state-error-primary)}\n.mmx-ui .mmx-alert strong,.mmx-ui .mmx-warn strong{font-weight:650}\n.mmx-ui .mmx-codebox{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-top:16px;padding:14px 16px;border:1px dashed var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-skeleton)}\n.mmx-ui .mmx-codelabel{display:block;margin:0 0 5px;color:var(--dsw-alias-label-secondary);font-size:11px;font-weight:600;letter-spacing:.04em;text-transform:uppercase}\n.mmx-ui .mmx-code{display:block;margin:0;color:var(--dsw-alias-label-primary);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:24px;line-height:1.3;letter-spacing:.12em;font-weight:650;overflow-wrap:anywhere}\n.mmx-ui .mmx-meta{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px;margin-top:10px;color:var(--dsw-alias-label-secondary);font-size:12px}\n.mmx-ui .mmx-link{color:var(--dsw-alias-label-primary);text-decoration:underline;text-underline-offset:2px;overflow-wrap:anywhere}\n.mmx-ui .mmx-link:hover{color:var(--dsw-alias-state-business-primary)}\n.mmx-ui .mmx-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}\n.mmx-ui .mmx-meter{min-width:0;overflow:hidden;padding:15px 16px 14px;border-radius:13px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-card-fill)}\n.mmx-ui .mmx-meterhead{display:flex;align-items:baseline;justify-content:space-between;flex-wrap:wrap;gap:4px 10px;margin-bottom:11px}\n.mmx-ui .mmx-metername{color:var(--dsw-alias-label-secondary);font-size:12px;font-weight:600}\n.mmx-ui .mmx-meterval{color:var(--dsw-alias-label-primary);font-size:16px;line-height:1.3;font-weight:650;overflow-wrap:anywhere}\n.mmx-ui .mmx-meterval.unlimited{color:var(--dsw-alias-state-success-primary);font-size:15px}\n.mmx-ui .mmx-track{width:100%;height:7px;overflow:hidden;border-radius:999px;background:var(--dsw-alias-bg-skeleton)}\n.mmx-ui .mmx-fill{height:100%;border-radius:inherit;background:var(--dsw-alias-state-success-primary);transition:width 250ms ease}\n.mmx-ui .mmx-reset{margin:9px 0 0;color:var(--dsw-alias-label-secondary);font-size:11px;line-height:1.5;overflow-wrap:anywhere}\n.mmx-ui .mmx-empty{margin:0;color:var(--dsw-alias-label-secondary);font-size:13px}\n.mmx-ui .mmx-footer{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 16px;margin-top:15px;color:var(--dsw-alias-label-secondary);font-size:12px}\n.mmx-ui .mmx-confirm{margin-top:16px;padding:16px;border:1px solid var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-skeleton)}\n.mmx-ui .mmx-confirm p{margin:0;font-size:13px;line-height:1.6}\n.mmx-ui .mmx-confirm .mmx-desc{margin-top:4px}\n.mmx-ui .mmx-confirm .mmx-actions{margin-top:14px;gap:9px}\n\n.mmx-ui .mmx-quota{display:inline-flex;align-items:center;min-width:0}\n.mmx-quota-trigger{appearance:none;display:inline-flex;align-items:center;align-self:stretch;gap:5px;margin:0;padding:2px 7px;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-tertiary,#8a8a8a);font-family:inherit;font-size:12px;font-weight:450;line-height:18px;white-space:nowrap;cursor:pointer;font-variant-numeric:tabular-nums}\n.mmx-quota-trigger:hover,.mmx-quota-trigger[aria-expanded=true]{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.14));color:var(--dsw-alias-label-primary,#222)}\n.mmx-quota-trigger:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary,#5686fe);outline-offset:1px}\n.mmx-quota-trigger .mmx-quota-brand{color:var(--dsw-alias-label-secondary,#555);font-weight:600}\n.mmx-quota-trigger .mmx-quota-sep{opacity:.55}\n.mmx-quota-trigger strong{color:var(--dsw-alias-label-primary,#222);font-weight:600}\n.mmx-quota-trigger strong.unlimited{color:var(--dsw-alias-state-success-primary,#1a9b5c)}\n.mmx-quota-pop{position:fixed;z-index:1100;box-sizing:border-box;width:min(276px,calc(100vw - 24px));padding:12px 12px 10px;border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.28));border-radius:var(--dsw-radius-lg,14px);background:var(--dsw-specific-menu,var(--dsw-alias-card-fill,Canvas));box-shadow:var(--dsw-elevation-prominent,0 8px 32px rgba(0,0,0,.22));font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,#444);text-align:left;font-family:inherit}\n.mmx-quota-pop *{box-sizing:border-box}\n.mmx-quota-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px}\n.mmx-quota-title{flex:none;white-space:nowrap;font-size:13px;font-weight:600;line-height:20px;color:var(--dsw-alias-label-primary,CanvasText)}\n.mmx-quota-refresh{appearance:none;display:inline-flex;align-items:center;gap:4px;padding:3px 8px 3px 6px;margin:-2px -4px -2px 0;border:1px solid transparent;border-radius:999px;background:transparent;color:var(--dsw-alias-label-secondary,#444);font:inherit;font-size:11px;line-height:16px;font-weight:500;cursor:pointer;transition:background-color .12s ease,border-color .12s ease,color .12s ease}\n.mmx-quota-refresh:hover:not(:disabled){background:rgba(127,127,127,.10);border-color:var(--dsw-alias-border-l2,rgba(127,127,127,.34));color:var(--dsw-alias-label-primary,CanvasText)}\n.mmx-quota-refresh:disabled{opacity:.6;cursor:default}\n.mmx-quota-refresh:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary,#5686fe);outline-offset:1px}\n.mmx-quota-refresh svg{display:block;width:12px;height:12px}\n.mmx-quota-refresh.spin svg{animation:mmx-quota-spin .9s linear infinite}\n@keyframes mmx-quota-spin{to{transform:rotate(360deg)}}\n.mmx-quota-row+.mmx-quota-row{margin-top:12px}\n.mmx-quota-rowhead{display:flex;align-items:baseline;justify-content:space-between;gap:12px;margin-bottom:6px}\n.mmx-quota-rowname{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,#555);font-weight:500}\n.mmx-quota-rowval{font-size:13px;line-height:18px;font-weight:600;color:var(--dsw-alias-label-primary,CanvasText);font-variant-numeric:tabular-nums;white-space:nowrap}\n.mmx-quota-rowval.unlimited{color:var(--dsw-alias-state-success-primary,#1a9b5c)}\n.mmx-quota-track{width:100%;height:6px;overflow:hidden;border-radius:999px;background:var(--dsw-alias-bg-skeleton,rgba(127,127,127,.18))}\n.mmx-quota-fill{height:100%;border-radius:inherit;background:var(--dsw-alias-state-success-primary,#1a9b5c);transition:width .25s ease}\n.mmx-quota-reset,.mmx-quota-note{margin:5px 0 0;font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary,#666))}\n.mmx-quota-alert{margin:0 0 10px;font-size:11px;line-height:16px;color:var(--dsw-alias-state-warn-primary,#c47f00);overflow-wrap:anywhere}\n.mmx-quota-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:12px;padding-top:8px;border-top:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.24));font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary,#666));min-height:25px}\n@media(max-width:640px){.mmx-quota-trigger .mmx-quota-brand{display:none}.mmx-quota-trigger .mmx-quota-sep:first-of-type{display:none}}\n@media(prefers-reduced-motion:reduce){.mmx-quota-fill{transition:none}.mmx-quota-refresh.spin svg{animation:none}}\n@media(max-width:560px){.mmx-ui{padding:2px 0 24px}.mmx-ui .mmx-h{align-items:center;margin-bottom:16px}.mmx-ui .mmx-title{font-size:19px}.mmx-ui .mmx-sub{display:none}.mmx-ui .mmx-card{padding:17px;border-radius:15px}.mmx-ui .mmx-grid{grid-template-columns:1fr}.mmx-ui .mmx-code{font-size:21px;letter-spacing:.09em}.mmx-ui .mmx-actions{gap:8px}.mmx-ui .mmx-btn{padding:7px 12px}}\n@media(prefers-reduced-motion:reduce){.mmx-ui .mmx-skel span,.mmx-ui .mmx-spin svg{animation:none}.mmx-ui .mmx-fill{transition:none}}";

    function codeOf(value) {
      if (typeof value === 'string' && value.trim()) return value.trim();
      if (value && typeof value === 'object') {
        const c = value.code || value.errorCode || value.message;
        if (typeof c === 'string' && c.trim()) return c.trim();
      }
      return '';
    }
    function isAbort(error) {
      return !!error && (error.name === 'AbortError' || error.code === 20);
    }
    function readJson(url, options, signal) {
      const init = Object.assign({ credentials: 'same-origin', cache: 'no-store', headers: { accept: 'application/json' } }, options || {});
      init.signal = signal;
      return fetch(url, init).then(function (response) {
        return response.text().then(function (text) {
          let data = null;
          if (text) { try { data = JSON.parse(text); } catch (e) { data = null; } }
          if (!response.ok) {
            const reason = data && typeof data === 'object' ? data.error : null;
            return { ok: false, error: { code: codeOf(reason) || ('HTTP_' + response.status) } };
          }
          return data && typeof data === 'object' ? data : { ok: false, error: { code: 'INVALID_RESPONSE' } };
        });
      }).catch(function (error) {
        if (isAbort(error)) throw error;
        return { ok: false, error: { code: 'NETWORK_ERROR' } };
      });
    }
    function post(path, body, signal) {
      return readJson(BASE + path, { method: 'POST', headers: { accept: 'application/json', 'content-type': 'application/json' }, body: JSON.stringify(body || {}) }, signal);
    }
    function isStatus(value) {
      return !!value && typeof value === 'object' && value.ok === true && typeof value.authenticated === 'boolean';
    }
    function readSnapshot(value) {
      if (isStatus(value)) return value;
      if (value && value.ok === true && isStatus(value.status)) return value.status;
      return null;
    }
    function statusError(value) {
      if (value && value.error) return value.error;
      if (value && value.ok === false) return { code: codeOf(value) || 'UNKNOWN_ERROR' };
      return { code: 'INVALID_RESPONSE' };
    }

    function makeT(locale) {
      return function t(key, vars) {
        const table = locale === 'en' ? en : zh;
        const raw = Object.prototype.hasOwnProperty.call(table, key) ? table[key] : (Object.prototype.hasOwnProperty.call(zh, key) ? zh[key] : key);
        const value = String(raw);
        return vars ? value.replace(/\{(\w+)\}/g, function (m, name) { return Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : m; }) : value;
      };
    }
    function signedError(t, value, context) {
      const raw = codeOf(value);
      if (!raw) return t('errorGeneric');
      const key = raw.toUpperCase();
      if (context === 'quota') {
        if (key === 'RATE_LIMITED' || key === 'TOO_MANY_REQUESTS' || key === 'SLOW_DOWN') return t('errorQuotaRateLimited');
        if (key === 'HTTP_ERROR') return t('errorQuotaHttp');
        if (key === 'API_ERROR') return t('errorQuotaApi');
      }
      const known = {
        AUTH_EXPIRED: 'errorExpired', EXPIRED_TOKEN: 'errorExpired', INVALID_GRANT: 'errorExpired', LOGIN_EXPIRED: 'errorExpired', ISSUE_EXPIRED: 'errorExpired', DEVICE_CODE_EXPIRED: 'errorExpired', DEVICE_CODE_TIMEOUT: 'errorExpired',
        REAUTH_REQUIRED: 'errorReauth',
        RATE_LIMITED: 'errorRateLimited', TOO_MANY_REQUESTS: 'errorRateLimited', SLOW_DOWN: 'errorRateLimited',
        HTTP_ERROR: 'errorHttp', API_ERROR: 'errorApi',
        MALFORMED_RESPONSE: 'errorMalformed', INVALID_RESPONSE: 'errorMalformed',
        NETWORK_ERROR: 'errorNetwork', TIMEOUT: 'errorTimeout', ABORTED: 'errorAborted',
        ACCESS_DENIED: 'errorCancel', LOGIN_CANCELLED: 'errorCancel', CANCELLED: 'errorCancel', CANCELED: 'errorCancel',
        INVALID_REGION: 'errorRegion', UNSUPPORTED_REGION: 'errorRegion',
        REVOKE_FAILED: 'errorRevokeFailed', CREDENTIAL_DELETE_FAILED: 'errorCredentialDeleteFailed'
      };
      const normalized = raw.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
      const codeKey = known[key] ? key : normalized.toUpperCase();
      return known[codeKey] ? t(known[codeKey]) : t('errorUnknown', { code: raw });
    }
    function formatTime(ms, locale) {
      if (typeof ms !== 'number' || !isFinite(ms) || ms <= 0) return '';
      try { return new Date(ms).toLocaleString(locale === 'en' ? 'en-US' : 'zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch (e) { return new Date(ms).toLocaleString(); }
    }
    function formatExpiry(ms, t) {
      const sec = Math.ceil(Math.max(0, Number(ms) - Date.now()) / 1000);
      if (sec < 60) return t('expiresUnitSeconds', { seconds: sec });
      if (sec < 3600) return t('expiresUnitMinutes', { minutes: Math.ceil(sec / 60) });
      return t('expiresUnitHours', { hours: Math.ceil(sec / 3600) });
    }
    function remainingView(entry) {
      const unlimited = !!entry && entry.unlimited === true;
      const percent = entry && typeof entry.remainingPercent === 'number' && isFinite(entry.remainingPercent) ? entry.remainingPercent : null;
      const count = entry && typeof entry.remainingCount === 'number' && isFinite(entry.remainingCount) ? entry.remainingCount : null;
      const total = entry && typeof entry.totalCount === 'number' && isFinite(entry.totalCount) && entry.totalCount > 0 ? entry.totalCount : null;
      const fallbackCount = entry && typeof entry.total === 'number' && isFinite(entry.total) && entry.total > 0 ? entry.total : null;
      const countTotal = total === null ? fallbackCount : total;
      const n = percent !== null ? percent : (count !== null && countTotal !== null ? (count / countTotal) * 100 : null);
      return { unlimited: unlimited, pct: n === null ? null : Math.round(Math.max(0, Math.min(100, n))), count: count, total: countTotal };
    }
    function quotaFrom(status) {
      if (!status || status.authenticated !== true || status.reauthRequired === true || status.credentialError) return null;
      return status.quota && typeof status.quota === 'object' ? status.quota : null;
    }
    function hasQuota(quota) { return !!quota && !!(quota.fiveHour || quota.weekly || quota.video); }
    function IconRefresh() {
      return h('svg', { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
        h('path', { d: 'M13 3.5a9.5 9.5 0 1 0 9.5 9.5', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' })
      );
    }
    function QuotaMeter(props) {
      const entry = props.entry;
      const t = props.t;
      const view = remainingView(entry);
      const value = view.unlimited ? t('unlimited') : (view.count !== null ? t('remainingCount', { count: view.count, total: view.total === null ? '—' : view.total }) : (view.pct === null ? t('dockUnknown') : t('remaining', { percent: view.pct })));
      return h('div', { className: 'mmx-meter' },
        h('div', { className: 'mmx-meterhead' },
          h('span', { className: 'mmx-metername' }, props.label),
          h('span', { className: 'mmx-meterval' + (view.unlimited ? ' unlimited' : '') }, value)
        ),
        !view.unlimited && entry ? h('div', { className: 'mmx-track', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': view.pct === null ? undefined : view.pct, 'aria-valuetext': value, 'aria-label': props.label },
          h('div', { className: 'mmx-fill', style: { width: (view.pct === null ? 0 : view.pct) + '%' } })
        ) : null,
        entry && view.count !== null && view.total !== null ? h('p', { className: 'mmx-reset' }, t('remainingPercentValue', { percent: view.pct === null ? '—' : view.pct })) : null,
        entry && typeof entry.resetAtMs === 'number' ? h('p', { className: 'mmx-reset' }, t('resetsAt', { time: formatTime(entry.resetAtMs, props.locale) })) : null
      );
    }
    function useStatusPolling(ctx) {
      const localeService = ctx.locale;
      const [locale, setLocale] = useState(function () {
        try { return localeService.getSnapshot().active === 'en' ? 'en' : 'zh'; } catch (e) { return 'zh'; }
      });
      const [status, setStatus] = useState(null);
      const [, setLoadError] = useState(null);
      const [busy, setBusy] = useState(null);
      const [actionError, setActionError] = useState(null);
      const aliveRef = useRef(true);
      const seqRef = useRef(0);
      const loadingRef = useRef(false);
      const busyRef = useRef(false);
      const loadAbortRef = useRef(null);
      const actionAbortRef = useRef(null);
      const actionTimeoutRef = useRef(null);

      const load = useCallback(function () {
        if (loadingRef.current || busyRef.current || !aliveRef.current) return Promise.resolve();
        loadingRef.current = true;
        const seq = ++seqRef.current;
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        loadAbortRef.current = controller || null;
        const timeout = controller ? setTimeout(function () { if (controller) controller.abort(); }, 15000) : null;
        return readJson(BASE + '/status', {}, controller ? controller.signal : undefined).then(function (result) {
          if (!aliveRef.current || seq !== seqRef.current) return;
          const snapshot = readSnapshot(result);
          if (snapshot) {
            setLoadError(null);
            setActionError(function (current) { return current && current.code === 'POLL_INTERRUPTED' ? null : current; });
            setStatus(snapshot);
          } else {
            setLoadError(statusError(result));
          }
        }).catch(function (error) {
          if (!aliveRef.current || seq !== seqRef.current) return;
          setLoadError({ code: isAbort(error) ? 'TIMEOUT' : 'NETWORK_ERROR' });
        }).finally(function () {
          if (timeout) clearTimeout(timeout);
          if (seq === seqRef.current) { loadingRef.current = false; loadAbortRef.current = null; }
        });
      }, []);

      useEffect(function () {
        aliveRef.current = true;
        load();
        return function () {
          aliveRef.current = false;
          seqRef.current += 1;
          loadingRef.current = false;
          busyRef.current = false;
          if (loadAbortRef.current) loadAbortRef.current.abort();
          if (actionAbortRef.current) actionAbortRef.current.abort();
          if (actionTimeoutRef.current) clearTimeout(actionTimeoutRef.current);
        };
      }, [load]);

      useEffect(function () {
        if (typeof localeService.subscribe !== 'function') return undefined;
        const unsubscribe = localeService.subscribe(function () {
          try { if (aliveRef.current) setLocale(localeService.getSnapshot().active === 'en' ? 'en' : 'zh'); } catch (e) { /* ignore */ }
        });
        return function () { if (typeof unsubscribe === 'function') unsubscribe(); };
      }, [localeService]);

      const waiting = !!(status && status.pendingLogin);
      useEffect(function () {
        const tick = setInterval(function () { load(); }, waiting ? WAIT_MS : IDLE_MS);
        const timer = setInterval(function () { load(); }, IDLE_MS);
        const onFocus = function () { load(); };
        const onVisibility = function () { if (document.visibilityState === 'visible') load(); };
        window.addEventListener('focus', onFocus);
        document.addEventListener('visibilitychange', onVisibility);
        if (document.visibilityState === 'visible') load();
        return function () {
          clearInterval(tick);
          window.removeEventListener('focus', onFocus);
          document.removeEventListener('visibilitychange', onVisibility);
        };
      }, [load, waiting]);

      const act = useCallback(function (path, body, busyName) {
        if (busyRef.current || !aliveRef.current) return Promise.resolve();
        busyRef.current = true;
        setBusy(busyName);
        setActionError(null);
        const seq = ++seqRef.current;
        if (loadAbortRef.current) loadAbortRef.current.abort();
        loadingRef.current = false;
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        actionAbortRef.current = controller || null;
        actionTimeoutRef.current = controller ? setTimeout(function () { if (controller) controller.abort(); }, ACTION_TIMEOUT_MS) : null;
        return post(path, body, controller ? controller.signal : undefined).then(function (result) {
          if (!aliveRef.current || seq !== seqRef.current) return;
          const snapshot = readSnapshot(result);
          if (snapshot) {
            setLoadError(null);
            setStatus(snapshot);
          } else {
            setActionError(statusError(result));
          }
        }).catch(function (error) {
          if (!aliveRef.current || seq !== seqRef.current) return;
          setActionError({ code: isAbort(error) ? 'TIMEOUT' : 'NETWORK_ERROR' });
        }).finally(function () {
          if (actionTimeoutRef.current) clearTimeout(actionTimeoutRef.current);
          if (seq === seqRef.current) {
            busyRef.current = false;
            actionAbortRef.current = null;
            if (aliveRef.current) {
              setBusy(null);
              load();
            }
          }
        });
      }, [load]);

      const t = makeT(locale);
      return { locale: locale, t: t, status: status, loadError: loadError, actionError: actionError, busy: busy, load: load, act: act };
    }

    function StatusView(props) {
      const poll = useStatusPolling(props.ctx);
      const t = poll.t;
      const status = poll.status;
      const busy = poll.busy;
      const pending = !!(status && status.pendingLogin);
      const live = !!(status && status.authenticated === true && !pending);
      const reauth = !!(live && (status.reauthRequired === true || !!status.credentialError));
      const quota = live && !reauth && status && status.quota && typeof status.quota === 'object' ? status.quota : null;
      const quotaBusy = busy === 'refresh';
      const region = status && status.region === 'en' ? 'en' : 'cn';
      const regionLabel = region === 'en' ? t('regionEn') : t('regionCn');
      const [copied, setCopied] = useState(false);
      const [confirmLogout, setConfirmLogout] = useState(false);
      const aliveRef = useRef(true);
      const copyTimerRef = useRef(null);
      const logoutBtnRef = useRef(null);
      const confirmPrimaryRef = useRef(null);
      const confirmCancelRef = useRef(null);
      useEffect(function () { aliveRef.current = true; return function () { aliveRef.current = false; if (copyTimerRef.current) clearTimeout(copyTimerRef.current); }; }, []);
      useEffect(function () { if (copied) { copyTimerRef.current = setTimeout(function () { if (aliveRef.current) setCopied(false); }, 1800); } return function () { if (copyTimerRef.current) clearTimeout(copyTimerRef.current); }; }, [copied]);
      useEffect(function () {
        if (!confirmLogout) return undefined;
        if (confirmCancelRef.current) confirmCancelRef.current.focus();
        function onKeyDown(event) {
          if (event.key === 'Escape') { event.preventDefault(); setConfirmLogout(false); return; }
          if (event.key !== 'Tab') return;
          const primary = confirmPrimaryRef.current, cancel = confirmCancelRef.current;
          if (!primary || !cancel) return;
          const active = document.activeElement;
          if (event.shiftKey) {
            if (active === primary || active !== cancel) { event.preventDefault(); cancel.focus(); }
          } else if (active === cancel || active !== primary) {
            event.preventDefault(); primary.focus();
          }
        }
        document.addEventListener('keydown', onKeyDown);
        return function () { document.removeEventListener('keydown', onKeyDown); if (logoutBtnRef.current) logoutBtnRef.current.focus(); };
      }, [confirmLogout]);

      function startLogin() { if (!busy) { setConfirmLogout(false); poll.act('/login', {}, 'login'); } }
      function cancelLogin() { if (!busy) poll.act('/login/cancel', {}, 'cancel'); }
      function refreshQuota() { if (!busy) poll.act('/refresh', {}, 'refresh'); }
      function doLogout() { if (!busy) { setConfirmLogout(false); poll.act('/logout', {}, 'logout'); } }
      function copyCode() {
        const code = pending && status.pendingLogin ? status.pendingLogin.userCode : '';
        if (!code) return;
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code).then(function () { if (aliveRef.current) setCopied(true); }, function () { if (aliveRef.current) setCopied(false); });
        } catch (e) { if (aliveRef.current) setCopied(false); }
      }
      const shadow = pending ? null : h('div', { className: 'mmx-region' },
        h('p', { className: 'mmx-label' }, t('region') + ': ' + regionLabel),
        h('div', { className: 'mmx-actions' },
          h('button', { type: 'button', className: 'mmx-btn primary', onClick: startLogin, disabled: !!busy }, busy === 'login' ? t('loggingIn') : (live ? t('relogin') : t('login'))),
          live ? h('button', { type: 'button', ref: logoutBtnRef, className: 'mmx-btn danger', onClick: function () { setConfirmLogout(true); }, disabled: !!busy }, busy === 'logout' ? t('loggingOut') : t('logout')) : null
        )
      );

      const header = h('div', { className: 'mmx-h' },
        h('div', { className: 'mmx-brand' },
          h('span', { className: 'mmx-logo', 'aria-hidden': 'true', dangerouslySetInnerHTML: { __html: LOGO } }),
          h('div', null, h('h2', { className: 'mmx-title' }, t('title')), h('p', { className: 'mmx-sub' }, t('subtitle')))
        ),
        h('button', { type: 'button', className: 'mmx-btn mmx-iconbtn' + (busy === 'refresh' ? ' mmx-spin' : ''), onClick: refreshQuota, disabled: !!busy, title: busy === 'refresh' ? t('refreshing') : t('refresh'), 'aria-label': busy === 'refresh' ? t('refreshing') : t('refresh') }, h(IconRefresh, null))
      );

      const loadBanner = poll.loadError ? h('div', { className: 'mmx-alert', role: 'alert' },
        h('strong', null, t('errorTitle')), h('span', null, signedError(t, poll.loadError.code)),
        h('button', { type: 'button', className: 'mmx-btn', onClick: poll.load, disabled: !!busy }, t('retry'))
      ) : null;

      const skeleton = !status && !poll.loadError ? h('div', { className: 'mmx-card mmx-skel', role: 'status', 'aria-label': t('loading') },
        h('span', null), h('span', null), h('span', null), h('div', null, t('loading'))
      ) : null;

      const pendingBody = pending ? h('div', null,
        h('p', { className: 'mmx-desc' }, t('pendingDescription')),
        status.pendingLogin.userCode ? h('div', { className: 'mmx-codebox' },
          h('div', null, h('span', { className: 'mmx-codelabel' }, t('userCode')), h('code', { className: 'mmx-code', 'aria-label': t('userCode') }, status.pendingLogin.userCode)),
          h('button', { type: 'button', className: 'mmx-btn', onClick: copyCode }, copied ? t('codeCopied') : t('copyCode'))
        ) : null,
        h('div', { className: 'mmx-meta' },
          status.pendingLogin.verificationUriComplete || status.pendingLogin.verificationUri
            ? null
            : h('span', null, t('noLink')),
          typeof status.pendingLogin.expiresAtMs === 'number' ? h('span', null, t('expiresIn') + ': ' + formatExpiry(status.pendingLogin.expiresAtMs, t)) : null
        ),
        h('div', { className: 'mmx-actions' },
          status.pendingLogin.verificationUriComplete || status.pendingLogin.verificationUri
            ? h('a', { className: 'mmx-btn primary', href: status.pendingLogin.verificationUriComplete || status.pendingLogin.verificationUri, target: '_blank', rel: 'noopener noreferrer', style: { textDecoration: 'none' } }, t('openLink'))
            : null,
          h('button', { type: 'button', className: 'mmx-btn', onClick: cancelLogin, disabled: !!busy }, busy === 'cancel' ? t('cancelling') : t('cancelLogin'))
        ),
        h('span', { role: 'status', 'aria-live': 'polite', style: { position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' } }, copied ? t('codeCopied') : '')
      ) : null;

      const quotaBody = live && quota ? h('div', null, status.quotaError ? h('p', { className: 'mmx-alert', role: 'alert' }, h('strong', null, t('quotaFetchFailed')), h('span', null, signedError(t, status.quotaError, 'quota'))) : null,
        h('p', { className: 'mmx-label' }, t('quotaTitle')),
        hasQuota(quota) ? h('div', { className: 'mmx-grid' },
          quota.fiveHour ? h(QuotaMeter, { label: t('fiveHour'), entry: quota.fiveHour, locale: poll.locale, t: t }) : null,
          quota.weekly ? h(QuotaMeter, { label: t('weekly'), entry: quota.weekly, locale: poll.locale, t: t }) : null,
          quota.video ? h(QuotaMeter, { label: t('video'), entry: quota.video, locale: poll.locale, t: t }) : null
        ) : h('p', { className: 'mmx-empty' }, quotaBusy ? t('quotaRefreshing') : t('quotaEmpty')),
        h('div', { className: 'mmx-footer' },
          h('span', null, quotaBusy ? t('quotaRefreshing') : (typeof status.quotaFetchedAtMs === 'number' ? t('quotaUpdated', { time: formatTime(status.quotaFetchedAtMs, poll.locale) }) : '')),
          h('button', { type: 'button', className: 'mmx-btn', onClick: refreshQuota, disabled: !!busy }, quotaBusy ? t('refreshing') : t('refresh'))
        )
      ) : null;

      const emptyQuota = live && !quota ? h('div', null,
        status.quotaError ? h('p', { className: 'mmx-alert', role: 'alert' }, h('strong', null, t('quotaFetchFailed')), h('span', null, signedError(t, status.quotaError, 'quota'))) : null,
        h('p', { className: 'mmx-empty' }, quotaBusy ? t('quotaRefreshing') : t('quotaEmpty')),
        h('div', { className: 'mmx-actions' }, h('button', { type: 'button', className: 'mmx-btn', onClick: refreshQuota, disabled: !!busy }, quotaBusy ? t('refreshing') : t('refresh')))
      ) : null;

      const reauthReason = status && status.credentialError ? (status.credentialError.code || status.credentialError) : 'REAUTH_REQUIRED';
      const reauthBody = reauth ? h('div', null,
        h('p', { className: 'mmx-alert', role: 'alert' }, h('strong', null, t('reauthTitle')), h('span', null, t('errorReauth'))),
        status.quotaError && status.authenticated ? h('div', { className: 'mmx-actions' }, h('button', { type: 'button', className: 'mmx-btn', onClick: refreshQuota, disabled: !!busy }, quotaBusy ? t('refreshing') : t('refresh'))) : null
      ) : null;

      const liveBody = live && !pending ? h('div', null,
        reauth ? h('p', { className: 'mmx-desc' }, t('reauthDescription')) : null,
        quotaBody, emptyQuota, reauthBody,
        h('div', { className: 'mmx-meta' }, h('span', null, t('region') + ': ' + regionLabel))
      ) : null;

      const notices = [
        status && status.credentialError && !reauth ? h('div', { className: 'mmx-warn', role: 'alert' }, h('strong', null, t('errorTitle')), h('span', null, t('credentialError', { detail: String(status.credentialError) }))) : null,
        status && status.lastLoginError && !pending ? h('div', { className: 'mmx-warn', role: 'alert' }, h('strong', null, t('errorTitle')), h('span', null, t('lastLoginError', { code: signedError(t, status.lastLoginError) }))) : null,
        poll.actionError ? h('div', { className: 'mmx-alert', role: 'alert' }, h('strong', null, t('errorTitle')), h('span', null, signedError(t, poll.actionError.code || poll.actionError))) : null
      ];

      const confirm = confirmLogout ? h('div', { className: 'mmx-confirm', role: 'alertdialog', 'aria-modal': 'true', 'aria-label': t('logoutConfirmTitle') },
        h('p', null, t('logoutConfirmTitle')),
        h('p', { className: 'mmx-desc' }, t('logoutConfirmDescription')),
        h('div', { className: 'mmx-actions' },
          h('button', { type: 'button', ref: confirmPrimaryRef, className: 'mmx-btn danger solid', onClick: doLogout, disabled: !!busy }, busy === 'logout' ? t('loggingOut') : t('logoutConfirm')),
          h('button', { type: 'button', ref: confirmCancelRef, className: 'mmx-btn', onClick: function () { setConfirmLogout(false); }, disabled: !!busy }, t('logoutCancel'))
        )
      ) : null;

      const card = status ? h('div', { className: 'mmx-card' },
        h('div', { className: 'mmx-cardhead' },
          h('h3', { className: 'mmx-cardtitle' }, h('span', { className: 'mmx-cardicon' }, h('span', { 'aria-hidden': 'true', dangerouslySetInnerHTML: { __html: LOGO } })), pending ? t('pendingTitle') : live ? (reauth ? t('reauthTitle') : t('loggedInTitle')) : t('loggedOutTitle')),
          h('span', { className: 'mmx-state', role: 'status', 'aria-live': 'polite', 'data-tone': pending ? 'business' : live ? (reauth ? 'warning' : 'success') : 'neutral' }, h('span', { className: 'mmx-dot' }), pending ? t('waiting') : live ? (reauth ? t('reauthBadge') : t('authenticated')) : t('loggedOutTitle'))
        ),
        pending ? pendingBody : null,
        !pending && !live ? h('div', null,
          h('p', { className: 'mmx-desc' }, t('loggedOutDescription'))
        ) : null,
        liveBody, notices, shadow, confirm
      ) : null;

      return h('section', { className: 'mmx-ui', 'aria-busy': busy || (!status && !poll.loadError) ? 'true' : undefined },
        header, loadBanner, skeleton, card
      );
    }

    // ---- Composer quota readout (conversation.input.right, just before the model picker) ----
    // Mirrors the dsh-connect-workbuddy credit pill: a bare, quiet readout in the
    // composer row; clicking it opens an anchored popover with the quota meters.
    function QuotaPill(props) {
      const t = props.t;
      const [open, setOpen] = useState(false);
      const [refreshing, setRefreshing] = useState(false);
      const [refreshError, setRefreshError] = useState(null);
      const aliveRef = useRef(true);
      const seqRef = useRef(0);
      const rootRef = useRef(null);
      const buttonRef = useRef(null);
      const panelRef = useRef(null);
      const [position, setPosition] = useState(null);
      const [status, setStatus] = useState(null);
      const [loadError, setLoadError] = useState(null);

      const load = useCallback(function (force) {
        if (!aliveRef.current) return;
        if (!force && (typeof document !== 'undefined' && document.visibilityState === 'hidden')) return;
        const seq = ++seqRef.current;
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timeout = controller ? setTimeout(function () { if (controller) controller.abort(); }, 15000) : null;
        readJson(BASE + '/status', { cache: 'no-store' }, controller ? controller.signal : undefined).then(function (result) {
          if (!aliveRef.current || seq !== seqRef.current) return;
          const snapshot = readSnapshot(result);
          if (snapshot) { setLoadError(null); setStatus(snapshot); }
          else { setLoadError(statusError(result)); }
        }).catch(function (error) {
          if (!aliveRef.current || seq !== seqRef.current) return;
          setLoadError({ code: isAbort(error) ? 'TIMEOUT' : 'NETWORK_ERROR' });
        }).finally(function () {
          if (timeout) clearTimeout(timeout);
        });
      }, []);

      // Poll only while a quota view is actually on screen (the completed status
      // carries authenticated + quota). No timer runs for other providers' sessions
      // or for a signed-out account: before the first snapshot there is nothing to show.
      const quota = quotaFrom(status);
      useEffect(function () {
        aliveRef.current = true;
        load();
        const timer = setInterval(function () { load(); }, IDLE_MS);
        const onFocus = function () { load(); };
        const onVisibility = function () { if (document.visibilityState === 'visible') load(); };
        window.addEventListener('focus', onFocus);
        document.addEventListener('visibilitychange', onVisibility);
        return function () {
          aliveRef.current = false; seqRef.current += 1;
          clearInterval(timer);
          window.removeEventListener('focus', onFocus);
          document.removeEventListener('visibilitychange', onVisibility);
        };
      }, [load]);

      // While the popover is open, refresh the snapshot on open and every minute.
      useEffect(function () {
        if (!open) return undefined;
        load(true);
        const timer = setInterval(function () { load(true); }, IDLE_MS);
        return function () { clearInterval(timer); };
      }, [open, load]);

      // Escape closes the popover and returns focus to the readout.
      useEffect(function () {
        if (!open) return undefined;
        function onKeyDown(event) {
          if (event.key === 'Escape') { event.preventDefault(); setOpen(false); if (buttonRef.current) buttonRef.current.focus(); }
        }
        document.addEventListener('keydown', onKeyDown);
        return function () { document.removeEventListener('keydown', onKeyDown); };
      }, [open]);

      // Outside pointerdown closes it, same contract as the WorkBuddy credit pill.
      useEffect(function () {
        if (!open) return undefined;
        function onPointerDown(event) {
          const target = event.target;
          if (!(target instanceof Node)) return;
          if (rootRef.current && rootRef.current.contains(target)) return;
          if (panelRef.current && panelRef.current.contains(target)) return;
          setOpen(false);
        }
        document.addEventListener('pointerdown', onPointerDown);
        return function () { document.removeEventListener('pointerdown', onPointerDown); };
      }, [open]);

      // Position above the readout, clamped into the viewport; follow scroll/resize.
      useEffect(function () {
        if (!open) { setPosition(null); return undefined; }
        function place() {
          const anchor = buttonRef.current, panel = panelRef.current;
          if (!anchor || !panel) return;
          const rect = anchor.getBoundingClientRect();
          const width = panel.offsetWidth, height = panel.offsetHeight;
          const margin = 12, gap = 8;
          let left = rect.left;
          if (width > 0) left = Math.min(Math.max(left, margin), Math.max(margin, window.innerWidth - width - margin));
          let top = rect.top - gap - height;
          if (height > 0) top = Math.min(Math.max(top, margin), Math.max(margin, window.innerHeight - height - margin));
          setPosition({ left: Math.round(left), top: Math.round(top) });
        }
        place();
        window.addEventListener('scroll', place, true);
        window.addEventListener('resize', place);
        let observer = null;
        if (typeof ResizeObserver !== 'undefined' && panelRef.current) { observer = new ResizeObserver(place); observer.observe(panelRef.current); }
        return function () {
          window.removeEventListener('scroll', place, true);
          window.removeEventListener('resize', place);
          if (observer) observer.disconnect();
        };
      }, [open, status]);

      const view = quota ? remainingView(quota.fiveHour || quota.weekly || quota.video) : null;
      if (!view) return null;
      const primary = view.unlimited ? t('unlimited') : (view.pct === null ? t('dockUnknown') : view.pct + '%');
      const weekly = quota.weekly ? remainingView(quota.weekly) : null;
      const weeklyText = weekly ? (weekly.unlimited ? t('unlimited') : (weekly.pct === null ? t('dockUnknown') : weekly.pct + '%')) : '';

      function refresh() {
        if (refreshing) return;
        setRefreshing(true); setRefreshError(null);
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timeout = controller ? setTimeout(function () { if (controller) controller.abort(); }, ACTION_TIMEOUT_MS) : null;
        post('/refresh', {}, controller ? controller.signal : undefined).then(function (result) {
          if (!aliveRef.current) return;
          const snapshot = readSnapshot(result);
          if (snapshot) { setStatus(snapshot); setLoadError(null); }
          else { setRefreshError(statusError(result)); }
        }).catch(function (error) {
          if (!aliveRef.current) return;
          setRefreshError({ code: isAbort(error) ? 'TIMEOUT' : 'NETWORK_ERROR' });
        }).finally(function () {
          if (timeout) clearTimeout(timeout);
          if (aliveRef.current) setRefreshing(false);
        });
      }

      const rows = [];
      if (quota.fiveHour) rows.push({ key: 'fiveHour', label: t('fiveHour'), view: remainingView(quota.fiveHour), entry: quota.fiveHour });
      if (quota.weekly) rows.push({ key: 'weekly', label: t('weekly'), view: remainingView(quota.weekly), entry: quota.weekly });
      if (quota.video) rows.push({ key: 'video', label: t('video'), view: remainingView(quota.video), entry: quota.video });

      const errorCode = refreshError || (status && status.quotaError ? status.quotaError : null);
      const fetchedAt = status && typeof status.quotaFetchedAtMs === 'number' ? formatTime(status.quotaFetchedAtMs, props.locale || 'zh') : '';
      const rowViews = rows.map(function (row) {
        const v = row.view;
        const value = v.unlimited ? t('unlimited') : (v.pct === null ? t('dockUnknown') : t('remainingPercentValue', { percent: v.pct }));
        return h('div', { className: 'mmx-quota-row', key: row.key },
          h('div', { className: 'mmx-quota-rowhead' },
            h('span', { className: 'mmx-quota-rowname' }, row.label),
            h('span', { className: 'mmx-quota-rowval' + (v.unlimited ? ' unlimited' : '') }, value)
          ),
          !v.unlimited && v.pct !== null ? h('div', { className: 'mmx-quota-track', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': v.pct === null ? undefined : v.pct, 'aria-valuetext': value, 'aria-label': row.label },
            h('div', { className: 'mmx-quota-fill', style: { width: (v.pct === null ? 0 : v.pct) + '%' } })
          ) : null,
          row.entry && typeof row.entry.resetAtMs === 'number' ? h('p', { className: 'mmx-quota-reset' }, t('resetsAt', { time: formatTime(row.entry.resetAtMs, props.locale || 'zh') })) : null
        );
      });

      const panel = open ? h('div', {
        ref: panelRef, className: 'mmx-quota-pop', role: 'dialog', 'aria-label': t('dockTitle'),
        style: position ? { left: position.left + 'px', top: position.top + 'px' } : { left: '0px', top: '0px', visibility: 'hidden' }
      },
        h('div', { className: 'mmx-quota-head' },
          h('span', { className: 'mmx-quota-title' }, t('dockTitle')),
          h('button', { type: 'button', className: 'mmx-quota-refresh' + (refreshing ? ' spin' : ''), onClick: refresh, disabled: refreshing, title: t('quotaRefreshHint'), 'aria-label': refreshing ? t('refreshing') : t('refresh') },
            h('svg', { viewBox: '0 0 16 16', width: 12, height: 12, fill: 'none', 'aria-hidden': 'true', focusable: 'false' },
              h('path', { d: 'M13.3 8a5.3 5.3 0 1 1-1.55-3.75', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' }),
              h('path', { d: 'M13.4 2.2v2.9h-2.9', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' })
            ),
            h('span', null, refreshing ? t('refreshing') : t('refresh'))
          )
        ),
        errorCode ? h('p', { className: 'mmx-quota-alert', role: 'alert' }, t('quotaFetchFailed') + ' · ' + signedError(t, errorCode, 'quota')) : null,
        rowViews.length ? h('div', null, rowViews) : h('p', { className: 'mmx-quota-note' }, refreshing ? t('quotaRefreshing') : t('quotaEmpty')),
        h('div', { className: 'mmx-quota-foot' }, h('span', null, fetchedAt ? t('quotaUpdated', { time: fetchedAt }) : ''))
      ) : null;

      return h('span', { ref: rootRef, className: 'mmx-quota', role: 'status', 'aria-label': t('dockTitle') },
        h('button', { type: 'button', ref: buttonRef, className: 'mmx-quota-trigger', 'aria-haspopup': 'dialog', 'aria-expanded': open, title: t('dockTitle'), onClick: function () { setOpen(function (value) { return !value; }); } },
          h('span', { className: 'mmx-quota-brand' }, t('quotaBrand')),
          h('span', { className: 'mmx-quota-sep', 'aria-hidden': 'true' }, '·'),
          h('span', null, t('dockFiveHourShort')),
          h('strong', { className: view.unlimited ? 'unlimited' : undefined }, primary),
          weekly ? h('span', { className: 'mmx-quota-sep', 'aria-hidden': 'true' }, '·') : null,
          weekly ? h('span', null, t('dockWeeklyShort')) : null,
          weekly ? h('strong', { className: weekly.unlimited ? 'unlimited' : undefined }, weeklyText) : null
        ),
        panel && typeof document !== 'undefined' ? (0, require('react-dom').createPortal)(panel, document.body) : panel
      );
    }

    // The slot is rendered for every selected model; only the MiniMax MCode
    // provider owns this readout. The gate lives inside QuotaPillGate so another
    // provider neither draws a pill nor starts its status polling.
    function useActiveLocale(ctx) {
      const service = ctx.locale;
      const [locale, setLocale] = useState(function () {
        try { return service.getSnapshot().active === 'en' ? 'en' : 'zh'; } catch (e) { return 'zh'; }
      });
      useEffect(function () {
        if (!service || typeof service.subscribe !== 'function') return undefined;
        const unsubscribe = service.subscribe(function () {
          try { setLocale(service.getSnapshot().active === 'en' ? 'en' : 'zh'); } catch (e) { /* ignore */ }
        });
        return function () { if (typeof unsubscribe === 'function') unsubscribe(); };
      }, [service]);
      return locale;
    }

    var MCODE_PROVIDER_ID = 'minimax-mcode';
    function selectedProviderOf(projection) {
      const selection = projection && typeof projection === 'object' ? projection : null;
      const current = selection ? (selection.next || selection.lastUsed) : null;
      let provider = current && typeof current.provider === 'string' ? current.provider : '';
      if (provider.endsWith('-vision')) provider = provider.slice(0, -7);
      return provider && provider !== 'default' && provider !== 'auto' ? provider : '';
    }
    // Provider-scoped like the WorkBuddy credits readout: register the slot
    // unconditionally and return null for every other provider. QuotaPill is a
    // separate component, so an absent projection or a rerender never changes
    // this gate's hook order. The projection is a host standard hook; the legacy
    // absent case simply hides the readout rather than guessing a provider.
    function QuotaPillGate(props) {
      const useProjection = props && props.useProjection;
      const projection = typeof useProjection === 'function' ? useProjection('modelSelection') : null;
      if (selectedProviderOf(projection) !== MCODE_PROVIDER_ID) return null;
      return h(QuotaPillWithLocale, { ctx: props.ctx });
    }
    function QuotaPillWithLocale(props) {
      const locale = useActiveLocale(props.ctx);
      return h(QuotaPill, { t: makeT(locale), locale: locale });
    }

    const styleId = 'minimax-mcode-ui-style';
    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(function () { return ctx.locale.register(NS, { zh: zh, en: en }); });
        ctx.effect(function () {
          if (typeof document === 'undefined') return undefined;
          const existing = document.getElementById(styleId);
          if (existing) return undefined;
          const style = document.createElement('style');
          style.id = styleId;
          style.textContent = CSS;
          document.head.appendChild(style);
          return function () { if (style.parentNode) style.parentNode.removeChild(style); };
        });
        const t = ctx.locale.bind(NS);
        function SectionComponent(props) { return h(StatusView, { ctx: ctx, close: props && props.close }); }
        function QuotaComponent(props) { return h(QuotaPillGate, Object.assign({}, props, { ctx: ctx })); }
        function IconComponent(props) {
          const s = Math.max(12, Number(props && props.size) || 36);
          const svg = LOGO.replace('width="36" height="36"', 'width="' + s + '" height="' + s + '"').replace('id="mmx-bg"', 'id="mmx-icon-bg"').replace('url(#mmx-bg)', 'url(#mmx-icon-bg)').replace('id="mmx-ink"', 'id="mmx-icon-ink"').replace('url(#mmx-ink)', 'url(#mmx-icon-ink)');
          return h('span', { style: { display: 'inline-flex', width: s + 'px', height: s + 'px' }, 'aria-hidden': 'true', dangerouslySetInnerHTML: { __html: svg.replace(/<title>[^<]*<\/title>|<title\s*\/>/g, '') } });
        }
        ctx.slots.inject('settings.section', function () { return ctx.slots.register({ name: 'settings.section', id: 'minimax-mcode', order: 200, label: function () { return t('nav'); }, locale: NS }, SectionComponent); });
        ctx.slots.inject('settings.section.icon', function () { return ctx.slots.register({ name: 'settings.section.icon', id: 'minimax-mcode', order: 200, label: function () { return t('nav'); }, locale: NS }, IconComponent); });
        ctx.slots.inject('conversation.input.right', function () { return ctx.slots.register({ name: 'conversation.input.right', id: 'minimax-mcode-quota', order: 4, label: function () { return t('dockTitle'); }, locale: NS }, QuotaComponent); });
      }
    };
  }
});
