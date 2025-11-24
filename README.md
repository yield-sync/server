# Yield Sync Server

## Automated Testing
Run the following to run automated tests.

```shell
npm run test
```

This is great to keep a record of what all the current functions (or should be).

## ENV
SERVER__DATABASE__HOST=
SERVER__DATABASE__USER=
SERVER__DATABASE__PASSWORD=

## Initialize MySQL Database
```shell
npm run initializedb
```

# For Developers

## Logic Flow

CLIENT → HANDLER → SERVICE → DATABASE

### HANDLER

A handler is the part of the system that deals with incoming requests.

Think: “What do I do when a request arrives?”

#### Handler Function

* Is tied to I/O or routing
* Parses the request (HTTP, RPC, message queue, websocket, etc.)\
* Validates parameters
* Calls internal business logic (usually a service)
* Returns a response

##### Examples:

1) Express.js route handler
2) FastAPI endpoint function
3) AWS Lambda invocation handler
4) Gin/Golang HTTP handler
5) gRPC handler (server-side method)

#### What Handlers Do NOT Do

1) ❌ contain business rules
2) ❌ talk to the database directly (ideally)
3) ❌ implement domain logic

The handler’s job is request in → call service → response out.

### SERVICE

A service holds the system’s business logic. It is the functional brain of the application.

Think: “What should the system actually do?”

#### Service Function

Contains domain logic

Performs operations independent of transport (HTTP/REST/CLI/etc.)

Talks to repositories or databases

Enforces business rules

##### Examples:

`UserService.createUser()`

`OrderService.calculateCartTotal()`

`WalletService.transferTokens()`

`AuthService.verifyPassword()`

Services are pure application logic and can be used by:

1) HTTP handlers
2) CLI tools
3) Batch jobs
4) Schedulers
5) WebSockets
6) Unit tests
