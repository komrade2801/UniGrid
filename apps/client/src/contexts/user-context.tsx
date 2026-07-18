import { createContext, useContext, type ReactNode } from "react";

type UserRole = "owner" | "admin" | "trainer" | "parent" | "student";

interface UserContextType {
  userName: string;
  userRole: UserRole;
}

const UserContext = createContext<UserContextType | null>(null);

export function UserProvider({ 
  children, 
  userName, 
  userRole 
}: { 
  children: ReactNode; 
  userName: string; 
  userRole: UserRole;
}) {
  return (
    <UserContext.Provider value={{ userName, userRole }}>
      {children}
    </UserContext.Provider>
  );
}

export function useUser() {
  const context = useContext(UserContext);
  if (!context) {
    throw new Error("useUser must be used within UserProvider");
  }
  return context;
}
