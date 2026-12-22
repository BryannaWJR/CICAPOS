# 注册、Case Correspondence、拨款基础数据接通

本轮基于 `4e42da4`，独立分支 `S-sandyCC/analyze-155d57c-workflows`。保留回滚后的门户、Power Apps 页面与路由，选择性复用 GUID、真实父记录关联、提交回读的设计；没有整体恢复 `155d57c`。

## 同一笔记录如何流转

| 入口 | Dataverse 记录与字段 | Power Apps 对应展示 |
| --- | --- | --- |
| 公司注册 | `cicapos_companyregistration`：中英文名、BR/分行/有效期、公司类型、地址、网站/域名、指定联系人姓名/职务/电话/手机/邮箱、Submitted/提交时间 | Company Registrations / 注册队列 / 注册详情。注册参考号使用服务器 `cicapos_name`；注册 GUID 与 Account/CompanyID 分开 |
| 首次提问 | `cicapos_casequery`：name=主题、question=问题、Open/提问时间；只写 Funding / DR / PAL 三种父 lookup 中的一种 | Case Correspondence 的 Enquiries，列表主题与详情问题分别展示 |
| CIC 首次回答 | PATCH 同一个 Case Query GUID 的 answer、Answered；先读版本并用 If-Match，回读成功后才更新界面 | 详情中的 Message / Send answer；门户保留 Messages 布局，通过 Refresh answer 读取同一 GUID 的回答 |
| 拨款请求 | `cicapos_disbursementrequest`：Funding lookup、分期类型、Submitted、申领总额、提交时间；`cicapos_line_request` 深度创建每条 line 的 Funding Item lookup、spentamount、claimamount | Disbursement Requests / 详情 / 逐项余额表，展示服务器请求参考号、实付和申领金额 |

公司类型按已有 OptionSet 的五种选项映射。Q&A 主题上限 850 字，问题与回答上限 4000 字，来自仓库导出的表定义。DR 状态 542400006 是 Approved，542400007 是 Rejected，不能表示 Paid/Returned。

提交先检查真实父记录可读性；DR 另检查父 Funding Application 为 Approved，且每条 Funding Item 属于该父记录。旧 Funding 提交未保留明细 GUID 的情况，仅允许在该父记录下按名称、数量、单价做唯一精确匹配；重复或缺失匹配不提交。新 Funding 提交保留返回的明细 GUID。

每次创建保留客户端 GUID，成功回读同一记录后才清理表单并显示成功。失败重试先查询该 GUID，避免已保存但回读失败时重复创建。双击提交只完成一次本地确认；会话或表单变化不清理原草稿。

## 保持本轮最小范围

- 不改 table permissions、web roles、身份登录方式、菜单名、原生页面、旧 readiness 设置或插件启用状态。
- 增补三个已有表的 Web API enabled / 显式字段配置，补齐注册表字段配置；沿用现有服务端授权。
- 注册只创建注册申请，不创建或激活真实 Contact / Account。
- Q&A 仍是一问一答。后续提问保存为同一业务案件下的另一条问题，不覆盖第一条答案；正式补件流、多轮聊天、内部备注、分派不在本轮实现。
- 银行信息、股东、类别特定补充资料、文档内容/上传，以及 DR 发票号/供应商/发票日期没有在本轮接通。现有浏览器草稿保留；注册确认页和 DR 表单明确其范围，提交后不再伪造 DR 附件或 AI 通过结果。
- 注册审批/RFI、身份开通、完整拨款审批及银行付款没有扩展。

## 验证与证据边界

新增 `tests/record-connectivity.cjs`：实际门户注册校验与包装链、完整 DR 脚本与 AI 包装链 → 共享模拟 Dataverse 原始记录 → 实际 Power Apps hydration/详情 → 首次回答 → 门户同 GUID 刷新。覆盖重复点击、失败草稿保留、丢失回读后重试、会话切换、父记录未批准、外部明细、旧明细唯一/歧义匹配、回答并发冲突，并核对实际导出元数据、关系导航名和 Web API 字段配置。

同时运行现有公司门户、注册校验、enquiries、PAL 权限/页面/检查、Power Apps 公司/PAL、operations、operations review、完整读取、问答日期、Flow 打包与 native deployment 本地测试。Orca 本地合成数据页面检查了 Case Correspondence 回答区布局。

参考依据包含提供的 Grok 原型、实际 Power Apps Web Resource 代码及导出字段/表单。Power Apps 在线业务页此前停在 Microsoft 登录页，因此本轮不是登录态线上验收：没有部署、没有真实业务写入，也未验证目标站点现有授权及深度插入行为。上线联调仍需同时应用 Web API 配置与两端代码，并检查真实提交/回读结果；不能把本地测试当成已线上接通。
