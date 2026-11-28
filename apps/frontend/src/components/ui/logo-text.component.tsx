export const LogoTextComponent = () => {
  return (
    <div className="flex items-center gap-[10px]">
      <img src="/logo.svg" width={32} height={32} alt="" />
      <span className="text-[20px] font-[700] whitespace-nowrap">
        MiraiLabs Studio
      </span>
    </div>
  );
};
