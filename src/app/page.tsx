import HomeMenu from "@/components/HomeMenu";
import { Logo, Screen } from "@/components/Shell";

export default function Home() {
  return (
    <Screen>
      <Logo />
      <HomeMenu />
    </Screen>
  );
}
