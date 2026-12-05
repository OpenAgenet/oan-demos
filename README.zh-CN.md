<!--
  Copyright (c) 2026 OpenAgenet contributors

  Initial author: JINLIANG XU
  Email: jlxufly@gmail.com
-->

# OAN本地可视化演示

[English](README.md) | [简体中文](README.zh-CN.md)

`oan-demos`是OpenAgenet（OAN）的本地可视化演示系统，展示资源从注册、根节点验证、CDN发布、发现节点建索引、语义发现到可信调用的完整流程。

本仓集成演示界面、演示服务、Windows OAN节点可执行文件、NATS、Genesis身份夹具和Python智能体代码，可在一台Windows计算机上运行完整拓扑。

该项目用于在单机环境中可重复地说明OAN资源流水线。它启动真实本地节点进程，提交实际资源包，观察发布与建索引过程，再把服务事件转换为浏览器可见的拓扑和进度视图。它比静态架构图更具体，又比生产跨主机端到端演示更轻量。

开发者可以用它理解各模块职责、验证打包运行时版本、复现注册发现行为，或展示不同资源类型如何经过同一套基础设施。演示状态与官方OAN生产部署隔离，使用本地PostgreSQL、NATS、节点身份、端口和夹具。

本仓负责可视化和本地场景控制，不重新实现规范协议。当前节点二进制和身份夹具通过显式刷新流程从OAN兄弟仓复制；开发时也可选择源码模式，直接验证正在开发的兄弟仓。

详细部署说明见[`DEPLOYMENT.md`](DEPLOYMENT.md)。

## 运行

```powershell
cd D:\Works\VscodeProject\OAN\oan-demos
npm install
npm run demo
```

浏览器打开<http://127.0.0.1:5177>。演示API监听`127.0.0.1:8787`，浏览器通过`/events`接收SSE事件。

## 本地要求

- Node.js与npm；
- Python和`uv`；
- 本机PostgreSQL及`psql.exe`；
- Windows x64环境。

## 演示拓扑

- 1个根节点；
- 3个注册节点；
- 1个CDN节点和1个CDN发布器；
- 2个发现节点；
- 1个NATS JetStream；
- 可选Python服务智能体。

端口和运行参数见英文README及部署文档。

## 场景

- `service-agent`：注册一个服务智能体，完成发布、发现、凭证交换和可信调用；
- `mixed-four`：分别注册智能体服务、Skill、MCP服务器和工具/API；
- `mixed-1000`：高并发注册、发布和发现1000个混合资源。

本仓使用当前OAN DID、资源包和W3C VC契约。凭证按当前状态解析，不会用归档凭证静默替换当前凭证。

## 当前能力

- 一条命令启动本地网页、演示API、根节点、三个注册节点、CDN、发布器、两个发现节点、NATS和可选Python服务智能体；
- 执行真实注册校验、根节点核验、发布队列、CDN存储、发现同步和语义查询进度；
- 通过可视化拓扑和SSE事件展示资源在流水线中的变化，而不是播放预录结果；
- 在服务智能体场景中组合资源发现、当前VC解析、对端证据和受保护调用结果；
- 使用统一DID和资源包模型演示智能体服务、Skill、MCP服务器和工具/API；
- 通过1000个混合资源高并发场景展示吞吐、批处理、队列流转、双发现节点建索引和聚合进度；
- 支持稳定的打包运行时模式和跟随开发的兄弟仓源码模式，并提供显式同步命令；
- 提供类型检查、生产前端构建、当前凭证回归测试、API快照和有范围的进程清理。

本地演示保持基础设施职责可见：注册节点校验并提交，根节点授权和版本化，发布器移动已批准任务，CDN保存产物，发现节点建立可查询索引。界面不会绕过这些边界直接向最终索引写入资源。

打包拓扑中的身份材料只用于演示。刷新运行时会同步更新二进制和夹具，当前凭证回归测试确保已吊销或归档VC不会仅因仍存在于磁盘就被静默选中。

## 验证

```powershell
npm run typecheck
npm run build
npm run test:current-credential
```

## 刷新运行时

兄弟仓节点服务或身份夹具升级后执行：

```powershell
npm run sync:runtime
```

仅在开发调试时可设置`OAN_DEMOS_USE_BUNDLED_RUNTIME=false`，改为构建和运行兄弟实现仓。
