# Security

Please report a vulnerability with **Security → Report a vulnerability** on this repository's GitHub page, not in a public issue. You can write in English or Turkish. Expect a first answer within about a week. Only the newest version gets fixes.

The parts that matter most are the room server in `server/` and the room rules in `src/net/room.ts`: they accept messages from other players. The single-player game runs only in the player's own browser and keeps its data there.
