import MultiplayerMenu from "@/components/MultiplayerMenu";
import { Screen, WordsLogo } from "@/components/Shell";

export const metadata = { title: "Multiplayer · Naija Words" };

export default function WordsMultiplayerPage() {
  return (
    <Screen back>
      <WordsLogo />
      <MultiplayerMenu kind="words" />
    </Screen>
  );
}
