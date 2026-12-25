import MultiplayerMenu from "@/components/MultiplayerMenu";
import { PolyLogo, Screen } from "@/components/Shell";

export const metadata = { title: "Multiplayer · Naija Poly" };

export default function PolyMultiplayerPage() {
  return (
    <Screen back>
      <PolyLogo />
      <MultiplayerMenu kind="poly" />
    </Screen>
  );
}
