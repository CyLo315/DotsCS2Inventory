// Saved knife + glove combos (SQLite in the app, localStorage in the browser preview).
import { call, isTauri } from "./backend";
import { readJson, writeJson } from "./storage";

export type Combo = {
  id: number;
  name: string;
  knifeId: string;
  knifeFloat: number;
  knifeSeed: number;
  gloveId: string;
  gloveFloat: number;
  gloveSeed: number;
  createdAt: string;
};

const KEY = "dots.combos";

export const comboService = {
  async list(): Promise<Combo[]> {
    if (!isTauri()) return readJson<Combo[]>(KEY) ?? [];
    return call<Combo[]>("combo_list");
  },
  async save(c: Omit<Combo, "id" | "createdAt">): Promise<number> {
    if (!isTauri()) {
      const list = readJson<Combo[]>(KEY) ?? [];
      const id = Math.max(0, ...list.map((x) => x.id)) + 1;
      writeJson(KEY, [{ ...c, id, createdAt: new Date().toISOString() }, ...list]);
      return id;
    }
    return call<number>("combo_save", { combo: { ...c, id: 0, createdAt: "" } });
  },
  async remove(id: number): Promise<void> {
    if (!isTauri()) {
      writeJson(KEY, (readJson<Combo[]>(KEY) ?? []).filter((x) => x.id !== id));
      return;
    }
    await call("combo_delete", { id });
  },
};
