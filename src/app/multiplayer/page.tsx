import MultiplayerMenu from "@/components/MultiplayerMenu";
import { Logo, Screen } from "@/components/Shell";

export const metadata = { title: "Multiplayer · Naija Whot" };

export default function MultiplayerPage() {
  return (
    <Screen back>
      <Logo />
      <MultiplayerMenu />
    </Screen>
  );
}
