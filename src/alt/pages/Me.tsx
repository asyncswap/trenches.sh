import { LogOut } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { logout, openLogin, useWallet } from "../../trade/wallet";
import { CopyLine, PageHeader, showToast } from "../bits";

export const MePage = () => {
  const { profile, account } = useWallet();
  const fail = (e: unknown) =>
    showToast({ tone: "bad", text: (e as Error).message });

  return (
    <div className="max-w-md">
      <PageHeader title="Account" />
      <div className="grid gap-5">
        <div className="flex items-center gap-4">
          <Avatar className="size-12">
            {profile?.image ? (
              <AvatarImage src={profile.image} referrerPolicy="no-referrer" />
            ) : null}
            <AvatarFallback>
              {(profile?.handle ?? profile?.name ?? "?")[0]!.toUpperCase()}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <div className="fade-x overflow-hidden font-medium whitespace-nowrap">
              {profile?.name ?? (account ? "No name yet" : "Not logged in")}
            </div>
            {profile?.handle ? (
              <a
                href={`https://x.com/${profile.handle}`}
                target="_blank"
                rel="noreferrer"
                className="text-sm text-muted-foreground hover:underline"
              >
                @{profile.handle}
              </a>
            ) : null}
          </div>
        </div>
        {account ? <CopyLine text={account} /> : null}
        <div className="flex flex-wrap gap-2">
          {!account ? (
            <Button onClick={() => openLogin()}>Log in</Button>
          ) : (
            <>
              {profile?.handle ? null : (
                <Button variant="outline" onClick={() => openLogin()}>
                  Add X account
                </Button>
              )}
              <Button variant="outline" onClick={() => logout()?.catch(fail)}>
                <LogOut />
                Log out
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
