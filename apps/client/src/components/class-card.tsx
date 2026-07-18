import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Calendar, Clock, Users, MapPin, MessageCircle } from "lucide-react";
import { ParticipantLink } from "@/components/participant-link";
import { useLocation } from "wouter";

interface ClassCardProps {
  id: string;
  title: string;
  trainer: string;
  time: string;
  date: string;
  location: string;
  attendees: number;
  capacity: number;
  status: "scheduled" | "ongoing" | "completed";
  onAction?: () => void;
  actionLabel?: string;
  clickable?: boolean;
  attended?: number; // Количество присутствовавших (для завершённых событий)
}

const statusColors = {
  scheduled: "default",
  ongoing: "default",
  completed: "secondary",
} as const;

const statusLabels = {
  scheduled: "Запланировано",
  ongoing: "Идёт",
  completed: "Завершено",
};

export function ClassCard({
  id,
  title,
  trainer,
  time,
  date,
  location,
  attendees,
  capacity,
  status,
  onAction,
  actionLabel = "Подробнее",
  clickable = false,
  attended,
}: ClassCardProps) {
  const [, setLocation] = useLocation();

  const handleCardClick = (e: React.MouseEvent) => {
    if (clickable && !onAction) {
      e.preventDefault();
      setLocation(`/activities/${id}`);
    }
  };

  return (
    <Card 
      data-testid={`card-class-${id}`}
      className={clickable && !onAction ? "cursor-pointer hover-elevate" : ""}
      onClick={handleCardClick}
    >
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-2">
          <h3 className="font-semibold text-lg">{title}</h3>
          <Badge variant={statusColors[status]}>{statusLabels[status]}</Badge>
        </div>
        <div className="text-sm text-muted-foreground">
          <ParticipantLink name={trainer} asText />
        </div>
      </CardHeader>
      <CardContent className="space-y-2">
        <div className="flex items-center gap-2 text-sm">
          <Calendar className="h-4 w-4 text-muted-foreground" />
          <span>{date}</span>
        </div>
        <div className="flex items-center gap-2 text-sm">
          <Clock className="h-4 w-4 text-muted-foreground" />
          <span>{time}</span>
        </div>
        <div className="flex items-center gap-2 text-sm">
          <MapPin className="h-4 w-4 text-muted-foreground" />
          <span>{location}</span>
        </div>
        <div className="flex items-center gap-2 text-sm">
          <Users className="h-4 w-4 text-muted-foreground" />
          <span>
            {status === "completed" && attended !== undefined 
              ? `${attended}/${attendees} присутствовали` 
              : `${attendees} / ${capacity} участников`}
          </span>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="w-full mt-2"
          onClick={(e) => {
            e.stopPropagation();
            window.open(`/chat/${id}`, '_blank');
          }}
          data-testid={`button-chat-${id}`}
        >
          <MessageCircle className="h-4 w-4 mr-2" />
          Чат группы
        </Button>
      </CardContent>
      {onAction && (
        <CardFooter>
          <Button
            onClick={(e) => {
              e.stopPropagation();
              onAction();
            }}
            className="w-full"
            data-testid={`button-class-action-${id}`}
          >
            {actionLabel}
          </Button>
        </CardFooter>
      )}
    </Card>
  );
}

// Алиас для обратной совместимости с новым названием
export { ClassCard as GroupCard };