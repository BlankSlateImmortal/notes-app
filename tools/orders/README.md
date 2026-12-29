# Orders (laptop side)

The phone app's ORDERS tab writes to your private data repo; this tool reads the orders and writes the answers. It uses the repo and
token already set up for the tracker (`tools/tracker/README.md`) and refuses a public repo.

```sh
node tools/orders/orders.mjs list                       # what is waiting
node tools/orders/orders.mjs watch                      # look every minute, one line per new order
node tools/orders/orders.mjs working <id>               # the phone shows WORKING ON IT
node tools/orders/orders.mjs done <id> "Answer" --pic picture.jpg
node tools/orders/orders.mjs hold <id> "This needs your yes in the terminal."
```

`watch` only runs while the laptop is awake and online. The phone shows AWAY about 35 minutes after its last hello.

Tests: `node --test tests/orders.test.mjs`
