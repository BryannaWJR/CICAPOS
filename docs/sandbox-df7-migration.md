# Sandbox 部署失败恢复

当前候选为重新拉取的 main `1a01976862a57e57bdcbf6d52704daeda280b86b`，冻结源指纹 `00a8be3b7d685ba28bc9bd09dabd364f66a8baa28924c2b8a104adc9650f1ad6`。本次以旧 verified receipt 为已部署基线，恢复历史 df7 失败记录后直接发布最新 main 的完整候选，不把 df7 标记为已成功部署。当前固定 JS 为 `d40d4a13a6367665aa8fb9b444050327794707436b097d63a4c014db219fea8e`，候选程序集为 `03fdb17defa5e96b86b12980fa4d6ec3facbbb8c33bf339ed3eb2384a871a1ad`，完整注入 copy 为 `33de1f7d34de8bc0f0a7ce8e6f7af773f2bffaa87f0f749a9d7b77b5b6fd4bb1`。以下 df7 说明保留为历史流程依据，其中旧候选哈希和命令不能直接用于当前候选。

## JS 上传失败后的恢复

2026-12-22 实地只读检查确认：目标环境 `blockedattachments` 包含 `js`；前次依赖阶段创建了固定 GUID 的 Web File，但没有 `filecontent`，版本为 `10459708`。解除限制指从附件禁用扩展名列表移除 `js`，不是删除 JS 文件。该环境设置影响整个 Dataverse 环境，须取得用户明确许可后修改；恢复脚本自身不会修改环境设置。

`--resume-dependency <上次失败目录>` 只接受固定 pending SHA256 `a4753720…` 和 seal `e501e6c0…`，检查历史日志、冻结文件及原 verified receipt。新目录重新准备完整预检，CSS 必须已是候选字节且计划无上传；仅允许为版本 `10459708`、身份和元数据完整符合预期、没有 `filecontent` 的记录补传一次。已有内容或版本漂移均停止。上传完整字节读回通过后，才执行原有后端条件更新、页面条件更新及最终读回，再推进回执。历史失败目录不修改、不删除。

准备和执行使用上文相同命令，将 `--resume-css` 替换为 `--resume-dependency /Users/deloitte/ctf/CICAPOS/.local/sandbox-df7-resume-css-reviewed-run`，并使用一个新的运行目录。准备仅只读；执行的依赖阶段检查 `.js` 已解除限制，否则在上传前明确失败。

Dataverse 文件块提交没有记录版本条件参数，补传依赖依靠固定身份、空内容和版本的即时预检、独占本地部署锁和事后完整字节验证；无法排除外部管理员在上传期间并发编辑这一提供方限制。

仅用于 `df7a57b644bd2a5a4c9a0237d82b771408fbfdce` 的受审源快照 `9936b13c…`，原有效源回执必须为 `b67d1d64…`，目标固定 `org1f690222.crm5.dynamics.com` / site `ea8078b2-2728-4878-9694-7992c3061c1b`。普通 `./deploy.sh` 行为未放宽：其 companion guard 仍存在。

该入口复用 `deploy_release.Transport`、native 三方全树计划、既有 SDK backend prepare/conditional apply/readback 和 `PortalWebFileDeployment` 文件块上传。它不是通用建站、配置、权限、schema 或插件注册入口；不使用 `--lang`、`--ai-deploy`、PublishAll、强制 PAC 全上传。

## 固定证据

- 旧 Flow 允许完整 copy 的实际 UTF-8 SHA256 `f2e0756877ab5a7d6a30a5070ed3b846df063c5f8b2987f9fe4082037b82260e`，不是当前打包器重建的旧源码。原临时包已清理，现场 PAC 归档与此哈希的逐字节交叉核验已记录。
- 候选完整 copy 固定 `47262de4407ffbcc73ab55e158994b490b05078b3a653b7f9c3674f8bb44468a`，包括本次已验证现有配置注入。更换配置净荷会停止，需要重新审核适配而非绕过校验。
- 后端旧程序集实际读回 `7dc25d84643448ad977a7bef3747f90f706bc5d4c3e446303574f435e8197c5d`；候选 net462 DLL 固定 `77055b942dcf6d025971932f3380bcaaac89ea971aa2dc50fb6a8de4f16f6b5c`。
- companion 固定 GUID `45ef89de-7b9c-46ab-b414-1c898d8900ee`、type3、固定站、slug `citf-field-checks.js`，字节 SHA256 `b6d1713a69ec42ae90f8d868a28df93158963118aff88272f20ec16361991ce5`。
- AI 文件无独立引用、无云 GUID。本次变化仅 SCHEMA_KEYS、新 field_check ValidateForm 分支和注册分类提示；它们已分别与候选 Flow 内联完整 AST / 911字符字面量精确比对。该文件只作为受审支持源码留在回执，不创建云资产。两整个 IIFE 有历史差异，不能称整份版本相同。

## 本地准备与只读实地验证

从此适配工作树运行。不要将 `.env.local`、private SDK plan、原始 Flow、file download 输出或日志贴入公共聊天/提交；计划含既有浏览器配置。目录使用 umask077。SDK 在目标 receipt 所属项目根目录解析既有 `.local/auth`，不会因使用独立源码树而新建另一套认证上下文。

```sh
export DOTNET_ROOT=/Users/deloitte/ctf/CICAPOS/.local/dotnet
/Users/deloitte/ctf/CICAPOS/.local/dotnet/dotnet build plugins/CICAPOS.Register -c Release
python3 tests/sandbox-migration-test.py

python3 scripts/sandbox_migration.py prepare \
  --receipt /Users/deloitte/ctf/CICAPOS/.local/releases/verified.json \
  --run-dir /Users/deloitte/ctf/CICAPOS/.local/sandbox-df7-reviewed-run \
  --config /Users/deloitte/ctf/CICAPOS/.env.local \
  --dotnet /Users/deloitte/ctf/CICAPOS/.local/dotnet/dotnet \
  --pac /Users/deloitte/ctf/CICAPOS/.local/sandbox-pac/pac \
  --assembly /Users/deloitte/orca/workspaces/CICAPOS/portal-capacity-and-release-verification/plugins/CICAPOS.Plugins/bin/Release/net462/CICAPOS.Plugins.dll
```

`prepare` 仅认证及云端读取，不写云、不改 verified receipt。它读取完整 CSS PAC 树，冻结仅 CSS 变化的完整 native stage，再在依赖缺失时完成 SDK Flow身份/metadata/容量、backend唯一程序集/类型/API绑定、依赖固定身份/唯一CSS模板/现有字节冲突检查。它再次读取 PAC/SDK 即时状态并校验源未变化。输出仅本地 seal SHA256；具体传输输出保留到私有 `transport.log`。

此工作树需可用的 `.local/deploy-tools`（现有固定版本工具树可只读链接）；上述入口不自动 npm 安装，不自动重建 DLL，也不使用未审候选程序集。准备会冻结 Register 的完整 Release/net8.0 runner、输入、native树及适配脚本哈希。任何适配脚本/封包/runner变化都需要新目录重新准备。

Reviewer 审核 `seal.json`、SDK plan 摘要、native plan 仅 CSS 变化和只读输出。SDK计划有效15分钟，过期要选择新目录重新prepare；不通过调整时钟或改计划时间延长。准备失败后同目录不重用。

## Engineer 独占执行

独立审核通过后，由 Engineer 执行同目录的 apply，并将下面占位值替换为真正经过审核的 seal：

```sh
python3 scripts/sandbox_migration.py apply \
  --receipt /Users/deloitte/ctf/CICAPOS/.local/releases/verified.json \
  --run-dir /Users/deloitte/ctf/CICAPOS/.local/sandbox-df7-reviewed-run \
  --config /Users/deloitte/ctf/CICAPOS/.env.local \
  --dotnet /Users/deloitte/ctf/CICAPOS/.local/dotnet/dotnet \
  --pac /Users/deloitte/ctf/CICAPOS/.local/sandbox-pac/pac \
  --seal REVIEWED_SHA256
```

执行先持有目标 `.local/deploy.lock`，拒绝已有 pending/曾尝试写入的运行目录，并重复全部即时预检。执行顺序：

1. PAC 仅 CSS 变化上传并完整三方树读回；此时还未创建 companion，原全树期望仍有效。
2. SDK 重读 Flow/backend 前置及唯一CSS模板，companion若缺失则固定GUID Create一次、文件块上传一次、完整字节和metadata读回；若已有相同字节和正确metadata则不更新、不上传；冲突先停。
3. SDK 重验依赖、Flow未变和backend guard，既有条件更新仅修改程序集content，并读回字节/类型/API绑定。
4. 重验backend已读回以及Flow版本、metadata、容量和依赖，既有条件更新仅改Flow content，再读回。
5. SDK最后验证backend、Flow及依赖，fresh PAC最后只核CSS字节（不再拿创建JS前的全树期望比较新树）。
6. 只有全部通过，才将完整df7源快照和候选backend哈希写入 verified receipt，引用完整报告与seal，随后清理pending。Apps及其他源与原回执一致，未发布的源码没有被当作部署。

在任何可能写入前保存 `attempt.json` 和目标 `pending.json`。失败保存已完成阶段、确切失败阶段、下一步只读reconcile要求，补读SDK候选/原值/漂移状态及CSS哈希。网络响应丢失不证明未写；任何阶段失败都不继续后续阶段，不推进verified，不自动重放。运行目录只要曾尝试写入即拒绝再apply；不得删除attempt/pending绕过。人工依据读回确认云状态后另行审核恢复方案。

## 普通脚本后续

完整迁移成功后原目标 `verified.json` 保持标准 `cicapos-release-v1`，含完整df7文件、真实新backendSha256和migration证据。将经审核的适配代码按正常流程集成到main后，普通 `./deploy.sh --plan` 对同样df7部署源应无部署变化；未来其他已支持内容按已有标准差分继续。脚本/docs/register适配代码自身不触发发布。

companion后续变更在普通模式仍拒绝，尚未将本次例外泛化为通用更新授权。若只完成CSS或backend某阶段，原verified保持b67；以pending/report表达局部真实状态，绝不整份标记df7已上线。本次新入口不是后续任意版本的发布通道。
