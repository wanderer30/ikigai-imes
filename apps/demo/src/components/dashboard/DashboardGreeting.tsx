type DashboardGreetingProps = {
  userName: string;
};

export function DashboardGreeting({ userName }: DashboardGreetingProps) {
  return (
    <p className="text-lg text-foreground">
      Welcome back, {userName} 👋
    </p>
  );
}
