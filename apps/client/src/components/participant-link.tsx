import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Badge } from "@/components/ui/badge";
import { getParticipants, type ParticipantResponse } from "@/lib/api-participants";

interface ParticipantLinkProps {
  name: string;
  variant?: "default" | "secondary" | "outline" | "destructive";
  className?: string;
  asText?: boolean;
}

export function ParticipantLink({ name, variant = "secondary", className = "", asText = false }: ParticipantLinkProps) {
  const { data: participants } = useQuery<ParticipantResponse[]>({
    queryKey: ["/api/participants"],
    queryFn: getParticipants,
  });

  const participant = participants?.find((p) => p.fullName === name);

  if (!participant) {
    if (asText) {
      return <span className={className}>{name}</span>;
    }
    return (
      <Badge variant={variant} className={className}>
        {name}
      </Badge>
    );
  }

  if (asText) {
    return (
      <Link 
        href={`/users/${participant.id}`}
        data-testid={`link-participant-${participant.id}`}
        onClick={(e) => e.stopPropagation()}
      >
        <span className={`cursor-pointer hover:underline ${className}`}>
          {name}
        </span>
      </Link>
    );
  }

  return (
    <Link 
      href={`/users/${participant.id}`}
      data-testid={`link-participant-${participant.id}`}
      onClick={(e) => e.stopPropagation()}
    >
      <Badge variant={variant} className={`cursor-pointer hover-elevate active-elevate-2 ${className}`}>
        {name}
      </Badge>
    </Link>
  );
}

// Алиас для обратной совместимости с новым названием
export { ParticipantLink as OrganizationMemberLink };
