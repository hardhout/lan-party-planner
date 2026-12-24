import { queryOptions } from "@tanstack/react-query";
import { getMe, getInvite } from "./auth.functions";
import { getJoinLink, getSignup } from "./join.functions";
import { getGroup, listGroups, listKnownPeople } from "./groups.functions";
import { listGameLibrary, listGames } from "./games.functions";
import { getEvent, listEvents } from "./events.functions";
import { getPoll, listPolls } from "./polls.functions";
import { getAdmin } from "./admin.functions";
import { getServers } from "./servers.functions";
import { listFiles, listLibrary } from "./files.functions";
import { listProposals } from "./proposals.functions";
import type { Area } from "./permissions";

export const meQuery = queryOptions({ queryKey: ["me"], queryFn: () => getMe(), staleTime: 10_000 });
export const groupsQuery = queryOptions({ queryKey: ["groups"], queryFn: () => listGroups() });
export const adminQuery = queryOptions({ queryKey: ["admin"], queryFn: () => getAdmin() });
export const inviteQuery = (token: string) =>
  queryOptions({ queryKey: ["invite", token], queryFn: () => getInvite({ data: { token } }) });
export const joinLinkQuery = (token: string) =>
  queryOptions({ queryKey: ["join-link", token], queryFn: () => getJoinLink({ data: { token } }) });
export const signupQuery = (token: string) =>
  queryOptions({ queryKey: ["signup", token], queryFn: () => getSignup({ data: { token } }) });
export const groupQuery = (groupId: string) =>
  queryOptions({ queryKey: ["group", groupId], queryFn: () => getGroup({ data: { groupId } }) });
export const gamesQuery = (groupId: string) =>
  queryOptions({ queryKey: ["games", groupId], queryFn: () => listGames({ data: { groupId } }) });
export const gameLibraryQuery = (groupId: string) =>
  queryOptions({ queryKey: ["game-library", groupId], queryFn: () => listGameLibrary({ data: { groupId } }) });
export const eventsQuery = (groupId: string) =>
  queryOptions({ queryKey: ["events", groupId], queryFn: () => listEvents({ data: { groupId } }) });
export const eventQuery = (eventId: string) =>
  queryOptions({ queryKey: ["event", eventId], queryFn: () => getEvent({ data: { eventId } }) });
export const pollsQuery = (groupId: string) =>
  queryOptions({ queryKey: ["polls", groupId], queryFn: () => listPolls({ data: { groupId } }) });
export const pollQuery = (pollId: string) =>
  queryOptions({ queryKey: ["poll", pollId], queryFn: () => getPoll({ data: { pollId } }) });
export const serversQuery = (groupId: string) =>
  queryOptions({ queryKey: ["servers", groupId], queryFn: () => getServers({ data: { groupId } }) });
export const filesQuery = (groupId: string) =>
  queryOptions({ queryKey: ["files", groupId], queryFn: () => listFiles({ data: { groupId } }) });
export const libraryQuery = (groupId: string) =>
  queryOptions({ queryKey: ["library", groupId], queryFn: () => listLibrary({ data: { groupId } }) });
export const proposalsQuery = (groupId: string, area: Area) =>
  queryOptions({ queryKey: ["proposals", groupId, area], queryFn: () => listProposals({ data: { groupId, area } }) });
export const knownPeopleQuery = (groupId: string) =>
  queryOptions({ queryKey: ["known-people", groupId], queryFn: () => listKnownPeople({ data: { groupId } }) });
