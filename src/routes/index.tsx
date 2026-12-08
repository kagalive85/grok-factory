import { createFileRoute } from "@tanstack/react-router";
import { Brightworks } from "@/components/game/Brightworks";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  return <Brightworks />;
}
