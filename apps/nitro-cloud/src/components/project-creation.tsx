import { useNavigate } from "@tanstack/react-router";
import { useId, useRef, useState, type ComponentProps, type ReactElement } from "react";
import { createProject } from "../server/fns.ts";
import { Button } from "./reui/button.tsx";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "./reui/dialog.tsx";
import { Input } from "./reui/input.tsx";

export const projectCreationCopy = {
  title: "New project",
  description: "A project groups the iOS and Android apps of one product.",
  name: "Project name",
  placeholder: "Lumen Notes",
  invalidName: "Give the project a name of up to 80 characters.",
  createFailed: "Could not create the project.",
  cancel: "Cancel",
  create: "Create project",
  creating: "Creating project…",
} as const;

export function ProjectForm({
  onCreated,
  onPendingChange,
  dialog = false,
}: {
  onCreated?: () => void;
  onPendingChange?: (pending: boolean) => void;
  dialog?: boolean;
}) {
  const navigate = useNavigate();
  const id = useId();
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  const submit = (
    <Button type="submit" disabled={pending}>
      {pending ? projectCreationCopy.creating : projectCreationCopy.create}
    </Button>
  );
  return (
    <form
      className="project-form"
      noValidate
      aria-busy={pending}
      onSubmit={async (event) => {
        event.preventDefault();
        if (pending) return;
        const name = String(new FormData(event.currentTarget).get("name") ?? "").trim();
        if (!name || name.length > 80) {
          setError(projectCreationCopy.invalidName);
          return;
        }
        setError(undefined);
        setPending(true);
        onPendingChange?.(true);
        try {
          const { projectId } = await createProject({ data: { name } });
          await navigate({ to: "/projects/$projectId", params: { projectId } });
          onCreated?.();
        } catch {
          setError(projectCreationCopy.createFailed);
        } finally {
          setPending(false);
          onPendingChange?.(false);
        }
      }}
    >
      <label className="field">
        {projectCreationCopy.name}
        <Input
          type="text"
          name="name"
          placeholder={projectCreationCopy.placeholder}
          required
          maxLength={80}
          readOnly={pending}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? id : undefined}
          onChange={() => setError(undefined)}
        />
      </label>
      {error ? (
        <p className="error" id={id} role="alert">
          {error}
        </p>
      ) : null}
      {dialog ? (
        <DialogFooter className="project-form-footer">
          <DialogClose disabled={pending} render={<Button variant="outline" type="button" />}>
            {projectCreationCopy.cancel}
          </DialogClose>
          {submit}
        </DialogFooter>
      ) : (
        submit
      )}
    </form>
  );
}

export function CreateProjectDialog({
  trigger,
  open,
  onOpenChange,
  finalFocus,
}: {
  trigger?: ReactElement;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  finalFocus?: ComponentProps<typeof DialogContent>["finalFocus"];
}) {
  const [internalOpen, setInternalOpen] = useState(false);
  const setOpen = onOpenChange ?? setInternalOpen;
  const pending = useRef(false);
  return (
    <Dialog open={open ?? internalOpen} onOpenChange={(next) => !pending.current && setOpen(next)}>
      {trigger ? <DialogTrigger render={trigger} /> : null}
      <DialogContent className="cloud-dialog" showCloseButton={false} finalFocus={finalFocus}>
        <DialogHeader>
          <DialogTitle>{projectCreationCopy.title}</DialogTitle>
          <DialogDescription>{projectCreationCopy.description}</DialogDescription>
        </DialogHeader>
        <ProjectForm
          dialog
          onCreated={() => setOpen(false)}
          onPendingChange={(value) => {
            pending.current = value;
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
