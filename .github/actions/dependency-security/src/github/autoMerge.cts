interface Repo {
  owner: string;
  repo: string;
}
interface Action {
  github: {
    rest: {
      pulls: {
        get(
          input: Repo & { pull_number: number },
        ): Promise<{ data: { node_id: string; number: number; auto_merge: unknown } }>;
      };
    };
    graphql(query: string, variables: { id: string }): Promise<unknown>;
  };
  context: { repo: Repo };
  core: { info(message: string): void };
}
module.exports = async ({ github, context, core }: Action) => {
  const { data: pull } = await github.rest.pulls.get({
    ...context.repo,
    pull_number: Number(process.env.PULL_NUMBER),
  });
  if (process.env.AUTOMERGE === "true") {
    await github.graphql(
      `mutation ($id: ID!) {
      enablePullRequestAutoMerge(input: { pullRequestId: $id, mergeMethod: MERGE }) { clientMutationId }
    }`,
      { id: pull.node_id },
    );
    core.info(`#${pull.number} の auto-merge を有効にしました`);
  } else if (pull.auto_merge) {
    await github.graphql(
      `mutation ($id: ID!) {
      disablePullRequestAutoMerge(input: { pullRequestId: $id }) { clientMutationId }
    }`,
      { id: pull.node_id },
    );
    core.info(`レビューが必要なため #${pull.number} の auto-merge を解除しました`);
  }
};
