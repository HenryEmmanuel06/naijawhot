import HomeMenu from "@/components/HomeMenu";
import { PolyLogo, Screen } from "@/components/Shell";

export const metadata = { title: "Naija Poly" };

export default function PolyHome() {
  return (
    <Screen>
      <PolyLogo />
      <HomeMenu kind="poly" />
    </Screen>
  );
}
