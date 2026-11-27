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

export default tseslint.config(
  { ignores: ['dist/**', 'node_modules/**', 'backend/**', 'art/**', 'public/**', 'scripts/qa-*.cjs', '*.config.js'] },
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
      'prefer-const': 'error',
      'no-var': 'error',
    },
  },
  {
    // 测试与工具脚本：允许 console / 宽松一些
    files: ['src/**/__tests__/**/*.ts', 'scripts/*.mjs'],
    rules: { 'no-console': 'off' },
  },
);
