import firebaseRulesPlugin from "@firebase/eslint-plugin-security-rules";

export default [
  {
    ignores: ["dist/**/*", "habit-system/.next/**/*", "node_modules/**/*"],
  },
  firebaseRulesPlugin.configs["flat/recommended"],
];
