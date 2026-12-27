import { parsePhoneNumberFromString } from "libphonenumber-js";
export const stages = [
  "New",
  "Review",
  "Verified",
  "Qualified",
  "Converted",
  "Lost",
];
export function calculate(l) {
  const owned = l.verification === "Verified",
    qualified = ["Qualified", "Converted"].includes(l.stage);
  const factors = [
    [
      "Authenticity",
      30,
      [
        [10, l.name.split(/\s+/).length > 1, "Full name supplied"],
        [20, owned, "Ownership evidence verified"],
      ],
    ],
    [
      "Contactability",
      25,
      [
        [
          12,
          parsePhoneNumberFromString(l.phone || "")?.isValid(),
          "Valid international phone format",
        ],
        [8, l.email, "Email supplied"],
        [5, owned, "Contact confirmed"],
      ],
    ],
    ["Intent", 20, [[20, l.intent, "Interest confirmed by staff"]]],
    ["Customer fit", 15, [[15, l.fit, "Service fit confirmed by staff"]]],
    ["Conversion potential", 10, [[10, qualified, "Qualified or converted"]]],
  ].map(([name, max, rules]) => ({
    name,
    max,
    points: rules.reduce((n, [points, ok]) => n + (ok ? points : 0), 0),
    reasons: rules.map(
      ([points, ok, label]) => (ok ? "+" + points : "0") + " · " + label,
    ),
  }));
  const calculated = factors.reduce((n, f) => n + f.points, 0);
  return { calculated, factors, score: l.override?.value ?? calculated };
}
