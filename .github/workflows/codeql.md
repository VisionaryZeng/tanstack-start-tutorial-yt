## 先更正我最初给你的配置

我第一条回复里写的是 `codeql-action/init@v3` 和 `analyze@v3`，现在应该改成 **v4**。GitHub 在 2025 年 10 月发布了 CodeQL Action v4，运行在 Node.js 24 上，v3 计划在 2026 年 12 月随 GHES 3.19 一起被正式弃用，之后只有 v4 会获得新的分析能力。今天是 11 月底，这个日期已经非常近了。使用 advanced setup（也就是自己写 workflow 文件）的用户需要手动把引用改成 v4，使用 default setup 的用户则不需要做任何事。

## 它解决什么问题

CodeQL 是 GitHub 官方的**静态应用安全测试（SAST）**工具，解决的是第一性分析里的第一类风险：**你自己写的代码里有安全缺陷**。

它的工作方式不是搜关键字，而是把代码转换成可查询的数据库，再用一批查询规则去追踪**数据流**：看"不可信的输入"（HTTP 请求参数、表单、URL）能不能不经过净化，流到"危险的位置"。典型能发现的问题有 SQL 注入、XSS、命令注入、路径穿越、SSRF、不安全的正则（ReDoS）、硬编码凭据等。结果会出现在仓库的 **Security → Code scanning** 页面，PR 里也会直接标注到具体代码行。

## 修正后的配置

```yaml
name: CodeQL

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]
  schedule:
    - cron: '0 3 * * 1'

jobs:
  analyze:
    runs-on: ubuntu-latest
    permissions:
      security-events: write
      contents: read
      actions: read
    steps:
      - uses: actions/checkout@v4

      - uses: github/codeql-action/init@v4
        with:
          languages: javascript-typescript
          build-mode: none
          config-file: ./.github/codeql/codeql-config.yml

      - uses: github/codeql-action/analyze@v4
        with:
          category: /language:javascript-typescript
```

## 逐段解释

**触发条件**

- `push` 到 `main` 和针对 `main` 的 `pull_request`：PR 阶段发现问题最划算，合并后再跑一遍确认结果。
- `schedule` 每周一 UTC 03:00（北京时间上午 11:00）：即使你一周没改代码，也会重新扫一遍，因为 CodeQL 的规则库会持续更新，新规则可能发现旧代码里的问题。

**权限**

- `security-events: write`：把扫描结果上传到 Code scanning 页面必须有它，缺了会在最后一步报权限错误。
- `contents: read`：读取代码。
- `actions: read`：我记得这是私有仓库读取工作流运行信息时需要的，公开仓库可能不必要，我没有核对过，保留它没有坏处。

**`init` 步骤**

- `languages: javascript-typescript`：这一个值同时覆盖 JavaScript 和 TypeScript，不需要分开写。
- `build-mode: none`：JS/TS 是解释型语言，不需要编译，CodeQL 直接读源码。这是 JS/TS 的标准用法，不需要 `autobuild`。
- `config-file`：指向额外的配置文件，下面单独讲。

**`analyze` 步骤**

- 真正执行查询并上传结果。
- `category`：给这次分析打标签。同一个仓库如果有多组分析（比如以后再加别的语言），靠它区分，避免结果互相覆盖。`/language:xxx` 是常见写法。

## 配置文件 `.github/codeql/codeql-config.yml`

```yaml
name: custom-config
queries:
  - uses: security-extended
paths-ignore:
  - '**/routeTree.gen.ts'
  - 'src/generated/**'
  - '.output/**'
  - 'dist/**'
  - 'node_modules/**'
```

**`queries: security-extended`**：选择更大的一套安全查询。据我了解有三档，`default`、`security-extended`、`security-and-quality`，越往后规则越多，误报也越多。对于一个会处理用户输入和 AI 输出的项目，`security-extended` 是合理的中间选择，但具体各档包含什么，请以官方文档为准。

**`paths-ignore`**：排除不需要扫描的路径。我把之前写的 `**/generated/**` 改成了 `src/generated/**`，因为你的 Prisma 客户端实际生成在 `src/generated/prisma`。这些是工具生成的文件，扫它们既没意义又会产生噪音。另外要注意：CodeQL 的工作流没有 `prisma generate` 这一步，所以如果 `src/generated` 没有被提交到仓库，CI 里这个目录本来就不存在，这条规则也就没有实际作用，只有它被 Git 跟踪时才有用。

## 它的局限，需要清楚

1. **对 TanStack Start 可能没有专门建模。** 我之前说过，CodeQL 可能不会把 `createServerFn` 的入参识别为"远程输入源"，从而漏掉污点追踪。这是我的推测，没有验证过。验证办法就是之前说的"金丝雀测试"：故意写一个有漏洞的 server function，看它能不能被发现。
2. **找不到逻辑漏洞。** 比如某个 server function 忘了检查登录状态，在静态分析看来是一段完全合法的代码，这类问题只能靠 code review 和测试。
3. **有误报，也有漏报。** 出现告警要自己判断，可以在 Code scanning 页面把确认无关的标记为误报并写明原因。
4. **运行需要几分钟**，会拉长 PR 的等待时间。
5. **告警不一定会让 PR 变红。** 据我了解，`analyze` 这个任务本身在发现告警时通常仍然是成功的，是否阻止合并，取决于仓库里另外配置的 code scanning 合并保护规则，这一点我没有核对过，你可以在 Settings → Rules 里看。

## 使用前提：私有仓库需要付费功能

**公开仓库免费**。私有仓库使用 CodeQL 需要开通 GitHub Code Security（GHAS）。你没告诉我 `tanstack-start-tutorial-yt` 是公开还是私有，如果是私有，先确认有没有这个权限，否则 `analyze` 上传结果时会报错。

## 还有一个更省事的选择：default setup

除了自己写 workflow 文件，还可以在 Settings → Code security → Code scanning 里启用 **default setup**，由 GitHub 自动配置。它的好处是会自动跟随到 v4，不需要你手动改文件。代价是自定义能力较弱，我不确定它能不能读取你的 `paths-ignore` 配置文件。两种方式我记得不能同时启用，否则 advanced 的上传可能被拒绝，没有验证过。

对个人学习项目，default setup 的维护成本更低；想精细控制排除路径和规则集，就用自己写的 workflow。

## Dependabot 可以帮你跟版本

GitHub 的公告里也提到，可以用 Dependabot 来自动升级 Actions 的版本。你的 `dependabot.yml` 里的 `github-actions` 那段，正好会帮你跟进 `codeql-action`，这是我之前建议保留这一段的原因之一。

## 接下来

1. 确认仓库是公开的，或者有 GHAS。
2. 创建上面的两个文件，通过 PR 合并。
3. 到 Actions 页面看运行是否成功，再去 Security → Code scanning 看有没有告警。
4. 有余力时做一次金丝雀测试。

如果 `analyze` 在上传结果时报错，把第一条报错贴给我，大概率是权限或私有仓库的问题。