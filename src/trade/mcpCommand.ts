export const claudeCodeAdd = (url: string) => {
  const [, origin, key] = url.match(/^(.*\/mcp)\/(.+)$/) ?? [];
  return origin ? `claude mcp add --transport http trenches ${origin} --header "Authorization: Bearer ${key}"` : `claude mcp add --transport http trenches ${url}`;
};
