# 依存の自動更新とデプロイ

依存の更新は自動で merge され、`main` への merge はすべて承認なしで <https://kirinohanovel.com> にデプロイされます。

## Renovate による更新

1. [Renovate](../renovate.json) が更新の PR を作ります。
2. 必須チェックが動きます。`test` は lint とビルドのほか、本番ビルドを Chrome で開いて全ページが描画されるかを確認します（[`smoke-test.js`](../scripts/smoke-test.js)）。`preview` は Cloudflare にプレビューをアップロードします。
3. すべて通れば Renovate が merge します。メジャー更新も含みます。
4. `deploy` が `main` を Cloudflare Workers にデプロイします。

### いつ merge されるか

| 更新                                       | 待機          | merge する日 |
| ------------------------------------------ | ------------- | ------------ |
| npm パッケージ、GitHub Actions             | 公開から 7 日 | 土曜         |
| `package-lock.json` の作り直し（間接依存） | 公開から 7 日 | 土曜         |
| 脆弱性の修正                               | なし          | いつでも     |

- 待機中は PR もブランチも作りません。乗っ取られた版は数日で見つかることが多いためです。
- `package-lock.json` の PR は、毎週月曜の未明に作られます。
- `package.json` の `wrangler` と、workflow の `wranglerVersion` は同じ PR で更新されます。
- GitHub Actions の版が同じままコミットだけが変わったときは、改ざんの可能性があるので手動で確認して merge します。

チェックが落ちた PR は開いたまま残るので、手動で対応します。更新の一覧は、Renovate が作る issue「Dependency Dashboard」で見られます。

## `flake.lock` の更新

[`flake-update`](workflows/flake-update.yaml) が、Renovate とは独立して毎週水曜 12:00 (JST) に更新します。`flake.lock` で決まるのは、開発環境と CI で使う Node.js などの版です。

1. `nix flake update` を実行し、`flake-update` ブランチに push する（更新がなければ終了）
2. そのブランチで `test` と `preview` を起動し、成功したら結果を commit status として付ける
3. PR を作り、CodeQL が終わるのを待って `main` に merge する
4. `deploy` を起動する

- `GITHUB_TOKEN` による push や merge では、ほかの workflow が自動では起動しません。そのため、`test`、`preview`、`deploy` を明示的に起動しています。
- 途中で失敗すると `main` は変わらず、翌週また最新の状態で試します。最後の `deploy` の起動だけが失敗したときは、`deploy` を手動で実行してください。
- 待機期間はなく、常に最新のコミットが入ります。
- `flake.nix` の `wrangler` と `corepack` は CI で使っていないので、壊れてもチェックでは気づけません。
- PR に、ジョブのない `test` や `preview` の失敗が残ることがあります。`flake-update` が成功していれば対応は不要です。
- 必須チェックを変えるときは、`flake-update.yaml` の `for name in test preview` も合わせて変更してください。
- 60 日間リポジトリに活動がないと、GitHub が定期実行を止めます。Actions の画面から再開してください。

手動で実行する場合:

```sh
gh workflow run flake-update.yaml --ref main
```

## チェックでは見つからないもの

- 見た目の崩れや操作の不具合。確認しているのは、ページが描画されることだけです。
- 待機期間のうちに誰も報告しなかった悪意あるコード。脆弱性の修正と `flake.lock` には待機期間がありません。

## 悪い更新がデプロイされたら

`npx wrangler rollback` で前の版に戻し、続けて `main` で該当の PR を revert します。revert しないと、次のデプロイで元に戻ってしまいます。

## GitHub の設定

- **ruleset `main branch protection`**: PR と CodeQL に加え、最新の `main` に追従したブランチでの `test` と `preview` の成功を必須にします。
- **Dependabot alerts**: 有効にします。Renovate が脆弱性の検出に使います。Dependabot 自体は PR を作りません。
- **Actions の設定**: 「Allow GitHub Actions to create and approve pull requests」をオンにします。`flake-update` が PR を作るのに使います。
