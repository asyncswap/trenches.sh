export const EnsName = ({ name, live = true }: { name: string; live?: boolean }) =>
  live ? (
    <a href={`https://app.ens.domains/${name}`} target="_blank" rel="noreferrer" className="text-sky-400 hover:text-foreground">
      {name}
    </a>
  ) : (
    <>
      {name} <span className="text-muted-foreground">on its way</span>
    </>
  );
