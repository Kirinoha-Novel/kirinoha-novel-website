# 依存の自動更新とデプロイ

依存の更新は自動で merge され、`main` への merge はすべて承認なしで <https://kirinohanovel.com> にデプロイされます。

## 流れ

1. [Renovate](../renovate.json) が更新の PR を作ります。
2. 必須チェックが動きます。`test` は lint とビルドのほか、本番ビルドを Chrome で開いて全ページが描画されるかを確認します（[`smoke-test.js`](../scripts/smoke-test.js)）。`preview` は Cloudflare にプレビューをアップロードします。
3. すべて通れば Renovate が merge します。メジャー更新も含みます。
4. `deploy` が `main` を Cloudflare Workers にデプロイします。

## いつ merge されるか

| 更新                                           | 待機          | merge する日 |
| ---------------------------------------------- | ------------- | ------------ |
| npm パッケージ、GitHub Actions                 | 公開から 7 日 | 土曜         |
| `package-lock.json` の作り直し（間接依存）     | 公開から 7 日 | 土曜         |
| `flake.lock`（Node.js などの開発・ビルド環境） | なし          | 土曜         |
| 脆弱性の修正                                   | なし          | いつでも     |

- 待機中は PR もブランチも作りません。乗っ取られた版は数日で見つかることが多いためです。
- `package-lock.json` と `flake.lock` の PR は、毎週月曜の未明に別々に作られます。
- `package.json` の `wrangler` と、workflow の `wranglerVersion` は同じ PR で更新されます。
- GitHub Actions の版が同じままコミットだけが変わったときは、改ざんの可能性があるので手動で確認して merge します。

チェックが落ちた PR は開いたまま残るので、手動で対応します。更新の一覧は、Renovate が作る issue「Dependency Dashboard」で見られます。

## `flake.lock` を Renovate で更新する理由

`main` の ruleset は PR を必須にしていて、例外も設定していません。そのため、workflow から `main` に直接 push する方式は、ruleset を緩めない限り使えません。Renovate の PR なら、ruleset を変えずに通常の必須チェックを通して merge できます。

lint、ビルド、スモークテストは `nix develop` の中で動くので、Node.js や npm の更新で壊れればチェックで気づけます。次のものは確認できません。

- `flake.nix` の `wrangler` と `corepack`。CI では使っていません。プレビューとデプロイは、Nix の外で `wrangler-action` が行います。

7 日の待機は付けていません。Renovate は flake の更新の公開日を取得できず、待機を設定すると保留されたままになるためです。待機が必要になったら、nixpkgs のブランチの push 履歴から 7 日以上前のコミットを選んで固定する仕組みを、別に作る必要があります。

## チェックでは見つからないもの

- 見た目の崩れや操作の不具合。確認しているのは、ページが描画されることだけです。
- 待機期間のうちに誰も報告しなかった悪意あるコード。脆弱性の修正と `flake.lock` には待機期間がありません。

## 悪い更新がデプロイされたら

`npx wrangler rollback` で前の版に戻し、続けて `main` で該当の PR を revert します。revert しないと、次のデプロイで元に戻ってしまいます。

## GitHub の設定

- **ruleset `main branch protection`**: PR と CodeQL に加え、最新の `main` に追従したブランチでの `test` と `preview` の成功を必須にします。
- **Dependabot alerts**: 有効にします。Renovate が脆弱性の検出に使います。Dependabot 自体は PR を作りません。
