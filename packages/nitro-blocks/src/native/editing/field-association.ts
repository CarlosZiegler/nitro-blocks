import { createContext } from "react";

export type FieldAssociation = { label: string; hint?: string };

export const FieldAssociationContext = createContext<FieldAssociation | undefined>(undefined);
