## 它解决什么问题

它解决的是**依赖会随时间变旧、变得不安全，而人很容易忘记去更新**。

你的项目有 40 多个依赖，其中很多版本迭代很快（TanStack 系列、Prisma、better-auth、Vite 都是）。靠手动检查，一般会发展成"能跑就不动"，直到某个依赖爆出漏洞，才发现已经落后了很多个大版本，升级成本变得很高。Dependabot 的做法是**定期检查有没有新版本，自动开一个 PR 把版本改好**，你只需要看 CI 是否通过，再决定合不合并。

## 先分清 Dependabot 的三个功能

这三个功能经常被混为一谈，而 `dependabot.yml` 只管其中一个：

| 功能 | 做什么 | 怎么开启 |
|---|---|---|
| **Dependabot alerts** | 依赖有已知漏洞时发出提醒 | Settings → Code security 里开关 |
| **Security updates** | 针对有漏洞的依赖，自动开修复 PR | 同样在 Settings 里开关，不需要配置文件 |
| **Version updates** | 不管有没有漏洞，只要有新版本就开升级 PR | **需要 `dependabot.yml`** |

所以这个文件解决的是"常规版本更新"。漏洞提醒和安全修复要去 Settings 里单独开，两者互补。

## 逐段解释

回顾一下这份配置：

```yaml
version: 2
updates:
  - package-ecosystem: npm
    directory: /
    schedule:
      interval: weekly
    groups:
      tanstack:
        patterns: ['@tanstack/*']
      prisma:
        patterns: ['prisma', '@prisma/*']
      minor-and-patch:
        update-types: [minor, patch]
  - package-ecosystem: github-actions
    directory: /
    schedule:
      interval: weekly
```

**`version: 2`**：配置文件格式的版本号，固定写 2。

**`package-ecosystem: npm`**：告诉 Dependabot 去检查哪类依赖。`npm` 这个值同样覆盖 pnpm，它会读取 `package.json` 和 `pnpm-lock.yaml`，升级时也会同步更新 lockfile。

**`directory: /`**：`package.json` 所在的位置，你的项目在仓库根目录，所以写 `/`。

**`schedule.interval: weekly`**：每周检查一次。可选 `daily`、`weekly`、`monthly`。依赖更新频繁的项目，选 `weekly` 能控制 PR 数量。

**`groups`**：把多个依赖的升级合并成**一个 PR**，这段是这份配置里最需要理解的部分：

- `tanstack`：所有 `@tanstack/*` 的包一起升级。这些包版本联动很紧，单独升级其中一个，容易出现版本不匹配。你的 `package.json` 里 TanStack 的包大多是精确版本，而且发布很频繁，不分组的话一周可能冒出七八个 PR。
- `prisma`：`prisma` 和 `@prisma/*` 必须保持同一版本，分开升级会报版本冲突，分组能避免这个问题。
- `minor-and-patch`：其余所有依赖的小版本和补丁版本合并成一个 PR。
- 这三个组的优先级按书写顺序：一个依赖同时匹配多个组时，归入**先出现的那个**。所以 `@tanstack/*` 不会被重复归入 `minor-and-patch`。

不属于任何组的更新，比如其他依赖的**大版本**升级，会各自单独开 PR，这是有意的，因为大版本可能包含破坏性变更，需要你单独看。

**第二段 `github-actions`**：检查你 workflow 文件里用到的 Action 版本，比如 `actions/checkout@v4`、`pnpm/action-setup@v4`。它同样会在有新版本时开 PR。这个很容易被忽略，但 Action 也是第三方代码，运行在你的流水线里，保持更新有安全意义。

## 开启之后你会遇到什么

1. **第一次启用会一下子出现好几个 PR。** 因为现有依赖已经落后一些版本了。Dependabot 对版本更新有默认的 PR 数量上限（我记得是 5 个），超出的会排队，之后慢慢补上。
2. **每个 PR 都会触发你的 CI。** 这正是前面把 CI 配好的价值：你不用手动测，看 `check` 是不是绿的就行。你的 CI 里用的是写在 workflow 里的假环境变量，不依赖仓库 Secrets，所以不会因为"Dependabot 的 PR 拿不到 Secrets"而失败。
3. **它不会自动合并。** 合不合并由你决定。
4. **配置文件必须在默认分支（main）上才生效。** 在功能分支里加了这个文件，Dependabot 不会读取，需要合并之后才开始工作。
5. 想手动触发一次，可以在仓库的 Insights → Dependency graph → Dependabot 标签页里点 Check for updates，这里也能看到运行日志和报错。

## 需要留意的几点

- **版本策略**：你的 `package.json` 里有很多精确版本（如 `@tanstack/react-router: 1.170.44`），也有带 `^` 的范围版本。Dependabot 会按你现有的写法去改，我没有在你的项目里实际运行过，具体行为以它开出来的第一批 PR 为准。
- **预发布版本**：你的 `nitro` 是 `3.0.260610-beta`，Dependabot 对预发布版本的处理我不确定会怎样，可能会提示新的 beta，也可能完全不提。这个包的更新建议你自己留意。
- **供应链风险**：自动升级也意味着新发布的版本会很快被引入。我记得 Dependabot 有 `cooldown` 选项，可以让它等新版本发布若干天后再提 PR，给社区发现问题留出时间，但具体语法我没有核对，要用的话请先查官方文档。无论如何，**合并前看一眼 CI 结果和更新内容**，不要无脑合并。
- **分组上限**：`minor-and-patch` 合成一个 PR 后，如果其中有一个依赖导致 CI 失败，整个 PR 就卡住了。遇到这种情况，在 PR 里让 Dependabot 忽略这个依赖，或者手动拆开处理。

## 建议的使用习惯

每周花几分钟扫一遍 Dependabot 的 PR：CI 绿的小版本更新直接合并，大版本更新单独看更新日志，再决定要不要升。这样依赖不会积压，每次改动都很小，出问题也容易定位。