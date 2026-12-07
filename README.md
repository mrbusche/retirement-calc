# retirement-calc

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