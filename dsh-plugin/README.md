# 陪伴 AI 记忆 / Companion memory

给 DeepSeek Harness 的本地文字陪伴插件。每个角色可以有自己的记忆。换个空白对话，用同一个名字开启，就能接着聊。不会导入安装以前的旧聊天。

**先试两句**。在「插件 → 添加插件」里填这个目录或安装包的绝对路径，安装后启用。在一个全新空白对话里单独发送 `/companion on 小鱼`，看到已开启的提示后再聊天。比如告诉她“我在西安大雁塔边买过一枚红色邮票”。新开对话，再发一次同名命令，然后问“还记得当年在西安那次吗？”

| 命令 | 用途 |
| --- | --- |
| `/companion on 小鱼` | 开启本次对话，使用“小鱼”的记忆。省略名称会使用 main |
| `/companion persona 嘴硬心软，少说教` | 设置角色底色，省略描述恢复默认 |
| `/companion pin 睡前喜欢听短故事` | 固定习惯，最多 4 条，合计有长度限制 |
| `/companion proactive on` 或 `off` | 允许或关闭本对话里的情绪联想，默认关闭 |
| `/companion status` | 查看空间、记录数和开关 |
| `/companion list 西安` | 在本地查看最近 12 条匹配的用户原话片段和编号，省略关键词看最近记录 |
| `/companion thoughts` | 看有来源、会过期的猜想 |
| `/companion only 7` | 第 7 条事件只在给线索时用 |
| `/companion correct 7 那天去的是杭州` | 更正第 7 条事件，产生新编号 |
| `/companion forget 7` | 从插件库移除该条、相同原话及关联索引和猜想 |
| `/companion clear CONFIRM` | 清空当前记忆空间，影响所有使用同名空间的对话 |
| `/companion off` | 停止本对话的记忆读写，恢复工具，保留插件库 |

适用于单人本机使用。空间名方便区分角色，同一 DSH 配置下能执行命令的人也能打开同名空间。启用时禁用本对话的工具，只支持纯文字。记忆库为配置目录内的 `companion-memory/memory.sqlite`，未加密。请勿发送秘密。选中的旧话和当前输入会随模型请求发送。

插件加载时，开启过的会话会被排除在 DSH 的额外会话日志上传之外，输入 `off` 后仍保留这项保护。DSH 自己的日志、命令结果、备份和已发送的数据不会随插件的删除命令一起清除。卸载或停用插件后，若 DSH 的上传开关开启，再使用旧会话可能补传历史。请先检查「设置 → 通用」里的会话日志上传选项。

## English

Install the absolute folder or archive path under **Plugins → Add plugin** in DeepSeek Harness and enable it. Start a blank chat and send `/companion on Fish` on its own. Tell your companion about a red stamp you bought in Xi’an. Start another blank chat, send the same command, then ask “Do you remember that time in Xi’an?” No old chats are imported.

Use `/companion` followed by one of the commands below.

- `on [name]` starts a named memory space. The default is `main`. Use `off` to stop and restore tools.
- `persona <style>` sets the companion's voice. Omit the text to reset it. `pin <habit>` keeps up to four short preferences.
- `proactive on` enables tentative emotional associations in this chat. The default is `proactive off`.
- `status`, `list [keyword]` and `thoughts` show status, up to twelve matching user excerpts with IDs, and expiring hypotheses.
- `only 7` requires a cue for event 7. `correct 7 <replacement>` gives it a new ID. `forget 7` removes matching identical entries and derived data.
- `clear CONFIRM` clears the entire named space across chats.

Single-user local profiles only. Anyone who controls this profile can open its named spaces. Companion chats disable tools and accept text only. Local storage is unencrypted at `companion-memory/memory.sqlite` under the profile. Never enter secrets. The model receives selected memories and your current message.

While loaded, this plugin excludes participating session IDs from the additional DSH session-log upload, even after `off`. Host logs, command results, backups and previously sent content remain separate. If you disable or remove the plugin, opening an old session can upload the backlog. Check **Settings → General → Upload Session Log when using the official model API** before doing so.

[中文指南](https://github.com/ARCHEON999/Companion-AI-Memory-Context-Token-Optimization/blob/main/docs/dsh-plugin.md) · [Guide and tests](https://github.com/ARCHEON999/Companion-AI-Memory-Context-Token-Optimization/blob/main/docs/dsh-plugin.en.md)
