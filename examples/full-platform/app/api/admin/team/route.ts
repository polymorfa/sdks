import { team } from "../../../../lib/polymorfa.js";
import { route } from "../../../../lib/route.js";

export const GET = route("admin", async () => {
  const client = team();
  const [current, members] = await Promise.all([
    client.teams.retrieve(),
    client.members.list(),
  ]);
  return { team: current.data.data, members: members.data.data };
});
