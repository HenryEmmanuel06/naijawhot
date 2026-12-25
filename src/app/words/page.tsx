import HomeMenu from "@/components/HomeMenu";
import { Screen, WordsLogo } from "@/components/Shell";

export const metadata = { title: "Naija Words" };

export default function WordsHome() {
  return (
    <Screen>
      <WordsLogo />
      <HomeMenu kind="words" />
    </Screen>
  );
}
