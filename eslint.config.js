/* ============================================================
   ESLint（flat config）。
   定位：只补 tsc 查不到的那类问题——hooks 规则、明显的错误写法、副作用。
   已经被 tsc 覆盖的（未使用变量、类型）不在这里重复配置，避免两套规则打架。

   约定：
   - 新增规则前先跑一遍全仓，确认存量干净再合入，否则 @typescript-eslint/no-explicit-any
     这种会一次冒出上百条告警，最后只能整条关掉。
   - `npm run lint` 只报错不警告；警告留给本地。
   ============================================================ */
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

export default tseslint.config(
  { ignores: ['dist/**', 'node_modules/**', 'backend/**', 'art/**', 'public/**', 'scripts/qa-*', 'scripts/*.cjs', 'scripts/*.ps1', '*.config.js'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
    },
    rules: {
      // hooks 的两条硬规则：调用顺序、依赖数组
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',

      // 项目里 r3f 的 props 大量是「声明了但不用」的回调参数，交给 tsc 的 noUnusedParameters 管
      '@typescript-eslint/no-unused-vars': 'off',
      '@typescript-eslint/no-explicit-any': 'error',
      'no-console': ['error', { allow: ['warn', 'error', 'debug'] }],
      eqeqeq: ['error', 'smart'],
      // 空 catch 在这里是刻意的（localStorage / 私有模式等不可用场景）
      'no-empty': ['error', { allowEmptyCatch: true }],
      'prefer-const': 'error',
      'no-var': 'error',
    },
  },
  {
    // 测试与工具脚本：允许 console / 宽松一些
    files: ['src/**/__tests__/**/*.ts'],
    rules: { 'no-console': 'off' },
  },
  {
    // 构建/冒烟/预算这些 node 脚本：Node 全局 + 允许 console
    // no-empty 也关掉：脚本里有不少刻意的空回调（page.evaluate 的空壳、轮询占位）
    files: ['scripts/*.mjs'],
    languageOptions: { globals: { ...globals.node } },
    rules: { 'no-console': 'off', 'no-empty': 'off' },
  },
  {
    // 冒烟 / soak 脚本里的 page.evaluate 回调跑在浏览器上下文，
    // 这里补上 DOM 全局（不是 Node 侧在用）
    files: ['scripts/smoke.mjs', 'scripts/p6-soak.mjs'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
);
