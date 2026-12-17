export type LookPreset = {
  id: string;
  name: string;
  note: string;
  background: string;
  ink: string;
  accent: string;
};

export const LOOKS: LookPreset[] = [
  {
    id: "linen",
    name: "Linen",
    note: "Warm paper and a clay accent",
    background: "#f4efe6",
    ink: "#1c1915",
    accent: "#9a4a2a",
  },
  {
    id: "grove",
    name: "Grove",
    note: "Quiet green on soft paper",
    background: "#f3f6f1",
    ink: "#1c2b24",
    accent: "#2f5d46",
  },
  {
    id: "ink",
    name: "Ink",
    note: "Crisp navy on warm white",
    background: "#f7f4ee",
    ink: "#16181d",
    accent: "#1f4b99",
  },
  {
    id: "night",
    name: "Night market",
    note: "Evening amber",
    background: "#f8f1ea",
    ink: "#241812",
    accent: "#c2410c",
  },
];

export function lookById(id: string): LookPreset | null {
  return LOOKS.find((look) => look.id === id) ?? null;
}
