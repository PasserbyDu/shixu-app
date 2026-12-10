# 接口模块

统一调用 `@/utils/request`，各模块均使用匿名公开接口（`needToken: false`），根地址在 `config/request.uts` 配置：

- `api/catalog.uts`：`GET /v1/catalog?build=`，按客户端版本读取远程发布目录快照并支持 `If-None-Match` ETag 校验。
- `api/events.uts`：`POST /v1/events/batch`，按本机匿名 `visitorId` 批量上报访问、点击与成功打开事件。
- `api/media-check.uts`：`/v1/media-check/jobs` 任务创建、原图临时上传检测、状态轮询与任务取消。图片仅临时上传至拾序自有服务执行合规检测，检测结束后服务端立即删除临时图片，工具计算与转换仍在本机完成。
