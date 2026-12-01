import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { initials } from "@/lib/format";
import { cn } from "@/lib/utils";

interface UserAvatarProps {
  name: string;
  src?: string | null;
  className?: string;
}

export function UserAvatar({ name, src, className }: UserAvatarProps) {
  return (
    <Avatar className={cn("size-8 ring-2 ring-card", className)}>
      {src && <AvatarImage src={src} alt={name} />}
      <AvatarFallback className="bg-primary-light text-xs font-medium text-primary-light-foreground">
        {initials(name)}
      </AvatarFallback>
    </Avatar>
  );
}
