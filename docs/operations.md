# 本机服务、数据与恢复

此版本按单机单进程验证。日常体验无需修改任何配置。预览地址为 [http://127.0.0.1:3210/](http://127.0.0.1:3210/)。在 Windows 双击 `start.cmd` 或在仓库根目录执行 `node server.mjs`。服务窗口运行期间可用。若端口被占用，请先确认原进程，避免同时启动两份服务。

## 用户数据

- 本机空间属于浏览器和网址。旧版数据库 `home-observatory` 在 IndexedDB 升级事务中从版本 1 转到版本 2。若提示等待升级，请先关闭打开此站点的其他旧版标签。下调版本前先导出备份，旧版程序不能直接打开新版数据库。
- 草稿按房屋自动保存，完成后才编入报告。游客草稿保存在此浏览器，账号草稿只保留在当前页面内存。多页面冲突时先复制本页尚未保存的内容，再重新读取最新草稿。
- 删除房屋会一并删除该空间中的照片、报告和本机草稿。修改房屋不会变更旧报告中的历史快照。跟进日期仅在工作台展示。离线状态不会补发账号写入或模型请求。
- 「数据与账号」可分批导出和导入。单份完整备份导入限制为 100 MiB，账号请求上限为 70 MiB，账号默认逻辑容量为 64 MiB。自动分批目标为 32 MiB。恢复前核对来源，JSON 中的文字是记录内容，没有数字签名或鉴定效力。重复报告会取消该批次。导入单份报告到同编号但已修改过的房屋时，也会拒绝以避免归属不明。
- 本机和账号备份均为明文。账户登录保护应用入口，数据库文件本身没有加密。资料不应放在多人共用且未受保护的系统账号中。公开前应评估存储加密、访问审计、数据最小化、删除与备份保留策略。

## 可选设置

仅在需要时把 [示例配置](../.env.example) 复制为本机 `.env`，使用 `node --env-file-if-exists=.env server.mjs`。不得提交密钥、私人照片、真实档案和数据库。直接运行 `node server.mjs` 只使用进程环境变量。

| 配置 | 默认 | 用途 |
| --- | --- | --- |
| PORT / HOST | 3210 / 127.0.0.1 | 默认只允许本机访问 |
| ACCOUNTS / SIGNUP | on / 本机 on | 设为 off 可关闭账号或仅关闭注册。配置公开来源时注册默认关闭 |
| SBHS_DB | data/sbhs.sqlite | SQLite 数据库文件。使用持久化磁盘，不放进公开资源目录 |
| USER_MB / ARCHIVE_MB | 64 / 2048 | 账号和全部账号的逻辑字节配额，单位 MiB，含 Base64 照片和元数据，不含 SQLite 日志、索引和空闲页。可用磁盘需另行监控 |
| MAX_ACCOUNTS | 200 | 限制账号数 |
| AI_BASE_URL / AI_API_KEY / AI_MODEL | 留空 | 三项均设置且启用账号才开放外部识别。支持带图片的 Chat Completions 兼容接口，基础 URL 例如 https://your-provider.example/v1 |
| AI_DAILY_USER / AI_DAILY_TOTAL | 5 / 50 | 外部模型每天按 UTC 重置的每账号和全局调用次数，失败调用也占次数。并发上限 2。调用次数不能保证金额上限 |
| PUBLIC_ORIGIN | 留空 | 未来 HTTPS 反向代理的准确来源，必须保留原 Host。生产模式或监听非回环地址必须设置 |

外部模式仅从已登录且单次勾选同意的请求获取照片，不转发房屋名称、地区、描述和回答。服务端只接受与照片逐张对应的枚举标签并映射为固定文案。无效响应明确报错，用户可取消勾选后沿用本机分析。供应商接口和数据保留政策尚未验证。公开前请核实计费、供应商预算硬上限、用户授权和删除机制。

## 数据库备份

**仅覆盖账号资料。** 游客资料需在对应的浏览器中导出。使用 Node 的 [SQLite 在线备份](https://nodejs.org/docs/latest-v24.x/api/sqlite.html) 能将活跃数据库复制为独立文件。以下示例在本机仓库根目录运行，使用默认数据目录和一个从未存在的新文件名。

```sh
node --env-file-if-exists=.env scripts/backup.mjs data/archive-2026-12-26.sqlite
```

工具检查数据库版本、完整性及外键，删除副本中的登录会话，再尝试以新文件名发布，不覆盖已有文件。目标文件系统需支持同卷硬链接。成功后应将备份存入受控、加密、独立于主机的存储。账号密码摘要、恢复码摘要和照片仍然属于敏感资料。

恢复时把备份复制成新的工作文件，保留原文件，避免手工覆盖运行中数据库及其 WAL。在本机 PowerShell 的仓库根目录可先使用以下临时设置验证一个恢复副本。

```powershell
Copy-Item -LiteralPath .\data\archive-2026-12-26.sqlite -Destination .\data\recovery-check.sqlite -ErrorAction Stop
$env:SBHS_DB = 'data/recovery-check.sqlite'
$env:PORT = '3281'
node server.mjs
```

打开 http://127.0.0.1:3281/，重新登录账号，核对报告计数、照片、跟进日期以及一份 PDF。结束后关闭该临时终端。如果需要正式切换，先停止目标服务，再把 SBHS_DB 指到已经验证的独立副本。恢复旧备份可能恢复旧密码或已删除的历史记录，需要按保留政策核查。

## 保护措施与公开前边界

账号使用随机盐和 scrypt，N=32768、r=8、p=3。会话随机值仅在 HttpOnly、SameSite=Strict Cookie 中传输，数据库存摘要，有效期七天。HTTPS 来源启用 Secure 和 __Host- 前缀。密码修改和恢复会撤销其他会话，并轮换恢复码。每次账号读写校验当前会话与工作空间，写操作校验来源、专用请求头、版本和大小。参考 [OWASP 密码存储](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)、[会话管理](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)和[跨站请求防护](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html)。

- 静态服务只公开指定资源。Service Worker 从构建时文件摘要生成缓存版本，默认联网优先，失败才读离线副本。每次改变前端文件后需要重启服务刷新离线清单。浏览器可自行清理存储。敏感接口不使用离线缓存。
- `GET /healthz` 检查进程与 SQLite 可读性，不代替磁盘容量、写入和端到端探测。账号照片按报告读取。SQLite 事务按账号工作空间版本拒绝陈旧写入。当前设计适合小规模单进程使用。
- 公开前需配置受信 HTTPS 代理和网络隔离，禁止直接访问后端端口。程序不信任转发来源 IP，代理下多个用户会共用一部分限流，应在入口增加真实来源限流、请求大小和慢连接保护。需演练并发、容量、告警、恢复、异常退出、账号滥用和访问控制，核查隐私告知及用户授权。尚未进行公网安全评估、外部供应商实测或真实房屋专业评审。
