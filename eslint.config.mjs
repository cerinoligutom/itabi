// Only what Oxlint cannot read yet: the template part of a Vue file
import vue from 'eslint-plugin-vue'
import ts from 'typescript-eslint'

export default [
  ...vue.configs['flat/essential'],
  {
    files: ['**/*.vue'],
    languageOptions: { parserOptions: { parser: ts.parser } },
    rules: { 'vue/multi-word-component-names': 'off' },
  },
]
