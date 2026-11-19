export type Bird = {
    id:String,
    name:String,
    theme:String,
    habitat:HabitatId[],
    description:String,
    found:String,
    size:String,
    lifeSpan:number,
    range:String[],
    fieldTip:String,
    lastOpened:Date
}

type HabitatId = "thicket" | "woodland" | "meadow" | "ocean" | "wetland" | "freshwater"; 
                               
