import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AuthProvider, readTestUser, useAuth } from "./auth.tsx";

const store = (value: string | null) => ({ getItem: () => value });
const alice = { id: "u1", name: "Alice", email: "alice@example.test" };

describe("readTestUser", () => {
  it("reads a well-formed test user", () => {
    expect(readTestUser(store(JSON.stringify(alice)))).toEqual(alice);
  });

  it("is signed out when nothing is stored", () => {
    expect(readTestUser(store(null))).toBeNull();
  });

  it("ignores malformed JSON and wrong shapes", () => {
    expect(readTestUser(store("{not json"))).toBeNull();
    expect(readTestUser(store("null"))).toBeNull();
    expect(readTestUser(store(JSON.stringify({ id: "u1", name: "A" })))).toBeNull();
  });
});

function Who() {
  const { user } = useAuth();
  return <p>{user ? user.name : "nobody"}</p>;
}

describe("AuthProvider", () => {
  it("provides the test user to the tree", () => {
    localStorage.setItem("gritleaf-test-auth-bypass", JSON.stringify(alice));
    render(
      <AuthProvider>
        <Who />
      </AuthProvider>,
    );
    expect(screen.getByText("Alice")).toBeInTheDocument();
  });

  it("defaults to localStorage and signed out", () => {
    localStorage.clear();
    render(
      <AuthProvider>
        <Who />
      </AuthProvider>,
    );
    expect(screen.getByText("nobody")).toBeInTheDocument();
  });

  it("is signed out without a provider", () => {
    render(<Who />);
    expect(screen.getByText("nobody")).toBeInTheDocument();
  });
});
