import { describe, expect, it } from "vitest";
import { parseHash, routeQuery } from "../src/lib/router";

describe("router parseHash", () => {
  it("parses home routes", () => {
    expect(parseHash("")).toEqual({ name: "home" });
    expect(parseHash("#")).toEqual({ name: "home" });
    expect(parseHash("#/")).toEqual({ name: "home" });
    expect(parseHash("#/home")).toEqual({ name: "home" });
    expect(parseHash("#/home?foo=bar")).toEqual({ name: "home" });
  });

  it("parses games hub and game feature routes", () => {
    expect(parseHash("#/games")).toEqual({ name: "games" });
    expect(parseHash("#/game")).toEqual({ name: "games" });
    expect(parseHash("#/game/scarlet-violet")).toEqual({
      name: "game",
      gameId: "scarlet-violet",
      feature: "dex",
    });
    expect(parseHash("#/game/scarlet-violet/sandwich")).toEqual({
      name: "game",
      gameId: "scarlet-violet",
      feature: "sandwich",
    });
    expect(parseHash("#/game/legends-za/donut")).toEqual({
      name: "game",
      gameId: "legends-za",
      feature: "donut",
    });
    expect(parseHash("#/game/sword-shield/curry")).toEqual({
      name: "game",
      gameId: "sword-shield",
      feature: "curry",
    });
    expect(parseHash("#/game/brilliant-diamond-shining-pearl/ev")).toEqual({
      name: "game",
      gameId: "brilliant-diamond-shining-pearl",
      feature: "ev",
    });
  });

  it("parses national dex and pokemon detail routes", () => {
    expect(parseHash("#/national")).toEqual({ name: "national" });
    expect(parseHash("#/pokemon/25")).toEqual({ name: "pokemon", speciesId: 25 });
    expect(parseHash("#/pokemon/1025?game=scarlet-violet&form=alola")).toEqual({
      name: "pokemon",
      speciesId: 1025,
    });
    expect(parseHash("#/pokemon/abc")).toEqual({ name: "not-found", hash: "/pokemon/abc" });
    expect(parseHash("#/pokemon")).toEqual({ name: "not-found", hash: "/pokemon" });
  });

  it("parses calc and battle routes", () => {
    expect(parseHash("#/calc")).toEqual({ name: "calc" });
    expect(parseHash("#/battle")).toEqual({ name: "battle", rest: "" });
    expect(parseHash("#/battle/team/edit")).toEqual({ name: "battle", rest: "team/edit" });
  });

  it("parses settings route and query tabs", () => {
    expect(parseHash("#/settings")).toEqual({ name: "settings" });
    expect(parseHash("#/settings?tab=battle")).toEqual({ name: "settings" });
    expect(routeQuery("#/settings?tab=battle").get("tab")).toBe("battle");
    expect(routeQuery("#/settings?tab=data").get("tab")).toBe("data");
  });

  it("returns not-found for unknown routes", () => {
    expect(parseHash("#/unknown/path")).toEqual({ name: "not-found", hash: "/unknown/path" });
  });
});
