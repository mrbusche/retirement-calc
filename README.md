# retirement-calc

## Local development

Install Node.js 22.18+, 24.11+, or 26+ and run:

```sh
npm ci
npm run dev
```

Run `npm test` for the Vitest suites, `npm run test:watch` to rerun them as you
work, and `npm run build` to generate the
production site in `dist`. Preview that build with `npm run preview`.
Use `npm run lint` for Vite+ linting or `npm run fmt` to format files.
The install also enables a pre-commit hook that formats and lints staged files.

The address bar contains a link to the current profile and updates as inputs
change. Opening a profile link replaces the locally saved profile. Use **Show
Profile Link** to select the link, or use **Export Profile** and **Load
Profile** for a JSON file.

Profile links and files contain financial details. Keep them private; URLs can
also appear in browser history and server logs.

Links use `profileVersion=1` and named parameters for each profile setting.
Accounts are represented by `taxableCount` and `nonTaxableCount`, followed by
indexed fields such as `nonTaxable.0.preset=trad_401k` and
`nonTaxable.0.balance=55000`. Generated links contain all required settings and
account fields, including names and IDs; use the application to generate a
complete link.

Enter the estimated monthly Social Security benefit for the selected starting
age in today's dollars. The starting age defaults to 62 and can be changed; the
benefit amount is not automatically adjusted when the age changes. The model
adjusts it for inflation and includes a full year of benefits from that age
during retirement. Surplus after-tax benefits are saved in
taxable investments. Benefits while working and the Social Security earnings
test are not modeled.

Federal benefit taxation uses the fixed combined-income thresholds and the
50%/85% rules, based on the income modeled by the calculator. The flat state
tax rate is applied to federally taxable benefits; actual state rules vary.
Other income, senior-specific deductions, and partial-year benefits are not
modeled.

Enter annual contributions separately for each account. Contributions are fixed
nominal dollars, added after investment growth at the end of each year before
retirement, and stop in the retirement year. Brokerage contributions increase
cost basis. The calculator does not enforce contribution limits or model wages,
employer matching, or tax deductions for contributions.
